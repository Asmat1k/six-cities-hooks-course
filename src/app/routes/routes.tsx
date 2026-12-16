import {
  Navigate,
  isRouteErrorResponse,
  useLoaderData,
  useLocation,
  useNavigation,
  useNavigationType,
  useRevalidator,
  useRouteError,
  useSearchParams,
} from 'react-router';
import {NavigationType} from 'react-router';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {addTransitionType, startTransition} from 'react';
import type {ReactNode} from 'react';
import type {RouteObject} from 'react-router';
import {FavoritesPage, selectVisibleFavoriteOffers} from '@/pages/favorites';
import {LoginPage} from '@/pages/login';
import {MainPage, parseSortValue} from '@/pages/main';
import {NotFoundPage} from '@/pages/not-found';
import {OfferPage} from '@/pages/offer';
import type {OfferPreview} from '@/entities/offer';
import {AppLayout} from '@/app/ui/app-layout';
import {readMainSnapshot, saveMainViewDetails, type MainHistorySnapshot} from '@/app/ui/main-history';
import {createOfferLoader, type OfferLoaderData} from './offer-loader';
import {useRecentlyViewed} from '@/hooks/use-recently-viewed/use-recently-viewed';
import {selectOffersByCity} from '@/app/store/catalog-selectors';
import {PageLoader, RequestError} from '@/shared/ui/page-states/page-states';
import {
  appStore,
  changeCity,
  fetchFavorites,
  fetchOffers,
  selectAuthInfo,
  selectCatalogStatus,
  selectCityName,
  selectCurrentOffer,
  selectFavoriteIds,
  selectFavoritesList,
  selectFavoritesStatus,
  selectNearbyOffers,
  selectNearbyStatus,
  selectOffers,
  selectReviews,
  selectReviewsStatus,
} from '@/app/store';
import type {AppStore} from '@/app/store';
import {useAppDispatch, useAppSelector, useAppStore} from '@/app/store/hooks';
import {CITIES, CITY_NAMES, DEFAULT_CITY_NAME} from '@/shared/config/cities';

const LOGIN_PATH = '/login';
const MAIN_PATH = '/';

function RouteStateScreen({children}: {children: ReactNode}) {
  return (
    <main className="page__main">
      <div className="container">
        <title>Six Cities</title>
        {children}
      </div>
    </main>
  );
}

function PrivateRoute({children}: {children: ReactNode}) {
  const auth = useAppSelector(selectAuthInfo);

  return auth !== null ? children : <Navigate to={LOGIN_PATH} replace />;
}

function GuestRoute({children}: {children: ReactNode}) {
  const auth = useAppSelector(selectAuthInfo);

  return auth !== null ? <Navigate to={MAIN_PATH} replace /> : children;
}

function MainSlotRoute() {
  return null;
}

function OfferHydrateFallback() {
  return (
    <RouteStateScreen>
      <PageLoader text="Loading offer…" />
    </RouteStateScreen>
  );
}

function OfferRouteError() {
  const error = useRouteError();
  const revalidator = useRevalidator();

  if (isRouteErrorResponse(error) && error.status === 404) {
    return <NotFoundPage />;
  }

  const message =
    isRouteErrorResponse(error) && typeof error.data === 'string' && error.data !== ''
      ? error.data
      : undefined;

  return (
    <RouteStateScreen>
      <RequestError
        text={message}
        onRetry={() => {
          void revalidator.revalidate();
        }}
      />
    </RouteStateScreen>
  );
}

function OfferRoute() {
  const loaderData = useLoaderData<OfferLoaderData | null>();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const isAuthorized = useAppSelector((state) => selectAuthInfo(state) !== null);
  const {addRecentlyViewed} = useRecentlyViewed();

  const liveOffer = useAppSelector(selectCurrentOffer);
  const liveNearby = useAppSelector(selectNearbyOffers);
  const liveNearbyStatus = useAppSelector(selectNearbyStatus);
  const liveReviews = useAppSelector(selectReviews);
  const liveReviewsStatus = useAppSelector(selectReviewsStatus);

  const isSnapshotActive =
    (navigation.state === 'loading' || revalidator.state === 'loading') && loaderData !== null;
  const offer = isSnapshotActive ? loaderData.offer : liveOffer ?? loaderData?.offer ?? null;
  const nearby = isSnapshotActive ? loaderData.nearby : liveNearby;
  const nearbyStatus = isSnapshotActive ? loaderData.nearbyStatus : liveNearbyStatus;
  const reviews = isSnapshotActive ? loaderData.reviews : liveReviews;
  const reviewsStatus = isSnapshotActive ? loaderData.reviewsStatus : liveReviewsStatus;

  const shownOfferId = offer?.id ?? null;

  useEffect(() => {
    if (shownOfferId !== null) {
      addRecentlyViewed(shownOfferId);
    }
  }, [shownOfferId, addRecentlyViewed]);

  const isNavigatingToOffer =
    navigation.state === 'loading' && navigation.location.pathname.startsWith('/offer/');

  if (offer === null) {
    return (
      <RouteStateScreen>
        <PageLoader text="Loading offer…" />
      </RouteStateScreen>
    );
  }

  return (
    <>
      {isNavigatingToOffer ? (
        <div className="route-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          <span className="loader__text">Loading offer…</span>
        </div>
      ) : null}
      <OfferPage
        offer={offer}
        reviews={reviews}
        nearbyOffers={nearby}
        reviewsStatus={reviewsStatus}
        nearbyStatus={nearbyStatus}
        onSectionRetry={() => {
          void revalidator.revalidate();
        }}
        isAuthorized={isAuthorized}
      />
    </>
  );
}

function matchSnapshotToView(
  snapshot: MainHistorySnapshot | undefined,
  sort: string,
  query: string,
): MainHistorySnapshot | undefined {
  if (snapshot === undefined) {
    return undefined;
  }

  return snapshot.sort === sort && snapshot.query === query ? snapshot : undefined;
}

type CityTransitionType = 'city-forward' | 'city-back';

interface MainViewEntry {
  locationKey: string;
  restoreSerial: number;
  cityName?: string;
  portionsCount?: number;
  scrollY?: number;
}

function getCityTransitionType(previousCityName: string, nextCityName: string): CityTransitionType {
  return CITY_NAMES.indexOf(nextCityName) > CITY_NAMES.indexOf(previousCityName)
    ? 'city-forward'
    : 'city-back';
}

function MainRoute() {
  const store = useAppStore();
  const dispatch = useAppDispatch();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [searchParams] = useSearchParams();
  const selectedCityName = useAppSelector(selectCityName);
  const catalogStatus = useAppSelector(selectCatalogStatus);

  const sortValue = parseSortValue(searchParams.get('sort'));
  const query = searchParams.get('q') ?? '';

  const [trackedEntryKey, setTrackedEntryKey] = useState(location.key);

  const [viewEntry, setViewEntry] = useState<MainViewEntry>(() => ({
    locationKey: location.key,
    restoreSerial: 0,
  }));

  const [displayedCityName, setDisplayedCityName] = useState(selectedCityName);
  const displayedCityNameRef = useRef(displayedCityName);

  if (trackedEntryKey !== location.key) {
    if (navigationType === NavigationType.Pop) {
      const restoredSnapshot = matchSnapshotToView(
        readMainSnapshot(location.key),
        sortValue,
        query,
      );

      const nextEntry: MainViewEntry = {
        locationKey: location.key,
        restoreSerial:
          restoredSnapshot === undefined ? viewEntry.restoreSerial : viewEntry.restoreSerial + 1,
        cityName: restoredSnapshot?.cityName,
        portionsCount: restoredSnapshot?.portionsCount,
        scrollY: restoredSnapshot?.scrollY,
      };

      if (
        nextEntry.locationKey !== viewEntry.locationKey ||
        nextEntry.restoreSerial !== viewEntry.restoreSerial ||
        nextEntry.cityName !== viewEntry.cityName ||
        nextEntry.portionsCount !== viewEntry.portionsCount ||
        nextEntry.scrollY !== viewEntry.scrollY
      ) {
        setViewEntry(nextEntry);
      }

      if (nextEntry.cityName !== undefined && displayedCityName !== nextEntry.cityName) {
        setDisplayedCityName(nextEntry.cityName);
      }
    }

    setTrackedEntryKey(location.key);
  }

  useLayoutEffect(() => {
    if (viewEntry.cityName !== undefined) {
      displayedCityNameRef.current = viewEntry.cityName;
      dispatch(changeCity(viewEntry.cityName));
    }
  }, [dispatch, viewEntry.cityName]);

  useEffect(() => {
    function handleStoreChange() {
      const nextCityName = selectCityName(store.getState());
      const previousCityName = displayedCityNameRef.current;

      if (previousCityName === nextCityName) {
        return;
      }

      displayedCityNameRef.current = nextCityName;

      startTransition(() => {
        addTransitionType(getCityTransitionType(previousCityName, nextCityName));
        setDisplayedCityName(nextCityName);
      });
    }

    return store.subscribe(handleStoreChange);
  }, [store]);

  const hasOffers = useAppSelector((state) => selectOffersByCity(state, displayedCityName).length > 0);
  const cityOffers = useAppSelector((state) => selectOffersByCity(state, displayedCityName));
  const allOffers = useAppSelector(selectOffers);

  if ((catalogStatus === 'idle' || catalogStatus === 'loading') && !hasOffers) {
    return (
      <RouteStateScreen>
        <PageLoader text="Loading offers…" />
      </RouteStateScreen>
    );
  }

  if (catalogStatus === 'error' && !hasOffers) {
    return (
      <RouteStateScreen>
        <RequestError
          onRetry={() => {
            void dispatch(fetchOffers());
          }}
        />
      </RouteStateScreen>
    );
  }

  const displayedCity = CITIES[displayedCityName] ?? CITIES[DEFAULT_CITY_NAME];

  return (
    <MainPage
      key={`${viewEntry.locationKey}:${String(viewEntry.restoreSerial)}`}
      cityNames={CITY_NAMES}
      selectedCityName={selectedCityName}
      displayedCity={displayedCity}
      offers={cityOffers}
      allOffers={allOffers}
      restoredPortions={viewEntry.portionsCount}
      restoredScrollY={viewEntry.scrollY}
      onMainViewChange={saveMainViewDetails}
      onCityChange={(cityName) => {
        dispatch(changeCity(cityName));
      }}
    />
  );
}

function FavoritesRoute() {
  const dispatch = useAppDispatch();
  const favoriteIds = useAppSelector(selectFavoriteIds);
  const list = useAppSelector(selectFavoritesList);
  const status = useAppSelector(selectFavoritesStatus);
  const catalogOffers = useAppSelector(selectOffers);

  useEffect(() => {
    void dispatch(fetchFavorites());
  }, [dispatch]);

  const listedIds = new Set(list.map((offer) => offer.id));
  const missingOffers = favoriteIds
    .filter((offerId) => !listedIds.has(offerId))
    .map((offerId) => catalogOffers.find((offer) => offer.id === offerId))
    .filter((offer): offer is OfferPreview => offer !== undefined);
  const visibleOffers = selectVisibleFavoriteOffers([...list, ...missingOffers], favoriteIds);

  if (status === 'idle' || status === 'loading') {
    return (
      <RouteStateScreen>
        <PageLoader text="Loading favorites…" />
      </RouteStateScreen>
    );
  }

  if (status === 'error') {
    return (
      <RouteStateScreen>
        <RequestError
          onRetry={() => {
            void dispatch(fetchFavorites());
          }}
        />
      </RouteStateScreen>
    );
  }

  return <FavoritesPage offers={visibleOffers} />;
}

export function getAppRoutes(store: AppStore = appStore): RouteObject[] {
  return [
    {
      element: <AppLayout store={store} mainSlot={<MainRoute />} />,
      children: [
        {
          path: '/',
          caseSensitive: true,
          element: <MainSlotRoute />,
        },
        {
          path: '/login',
          caseSensitive: true,
          element: (
            <GuestRoute>
              <LoginPage />
            </GuestRoute>
          ),
        },
        {
          path: '/favorites',
          caseSensitive: true,
          element: (
            <PrivateRoute>
              <FavoritesRoute />
            </PrivateRoute>
          ),
        },
        {
          path: '/offer/:id',
          caseSensitive: true,
          loader: createOfferLoader(store),
          element: <OfferRoute />,
          HydrateFallback: OfferHydrateFallback,
          errorElement: <OfferRouteError />,
        },
        {path: '*', element: <NotFoundPage />},
      ],
    },
  ];
}
