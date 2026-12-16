import {ScrollRestoration, UNSAFE_LocationContext as RouterLocationContext, useLocation, useNavigation, useNavigationType, useOutlet, useRevalidator} from 'react-router';
import {NavigationType} from 'react-router';
import type {Location} from 'react-router';
import {Provider} from 'react-redux';
import {
  Activity,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
  startTransition,
  addTransitionType,
} from 'react';
import type {ViewTransitionClassPerType} from 'react';
import {ViewTransition} from 'react';
import type {ReactNode} from 'react';
import {
  checkAuth,
  fetchNearbyOffers,
  fetchOffers,
  fetchReviews,
  logout,
  selectAuthCheckError,
  selectAuthInfo,
  selectFavoriteIds,
  selectIsCheckingAuth,
  selectCurrentOffer,
  selectNearbyStatus,
  selectOfferStatus,
  selectReviewsStatus,
  selectVerifiedToken,
} from '@/app/store';
import {appStore} from '@/app/store';
import type {AppStore} from '@/app/store';
import {useAppDispatch, useAppSelector} from '@/app/store/hooks';
import {readToken} from '@/shared/api/token';
import {Icons} from '@/shared/ui/icons/icons';
import {saveMainSnapshot} from './main-history';
import {useOnlineStatus} from '@/hooks/use-online-status/use-online-status';
import {
  OptimisticFavoritesProvider,
  useOptimisticFavoritesCount,
} from '@/hooks/use-optimistic-favorite/use-optimistic-favorite';
import {PageLoader, RequestError} from '@/shared/ui/page-states/page-states';
import {Footer} from './footer';
import {Header} from './header';

const MAIN_PATH = '/';
const OFFLINE_BANNER_TEXT = 'No connection';
const OFFER_RECOVERY_DELAY_MS = 300;

const ROUTE_ENTER_CLASSES: ViewTransitionClassPerType = {
  'offer-forward': 'vt-route-enter-forward',
  'offer-back': 'vt-route-enter-back',
  'default': 'none',
};

const ROUTE_EXIT_CLASSES: ViewTransitionClassPerType = {
  'offer-forward': 'vt-route-exit-forward',
  'offer-back': 'vt-route-exit-back',
  'default': 'none',
};

const NO_TRANSITION_CLASSES: ViewTransitionClassPerType = {'default': 'none'};

type RouteTransitionType = 'offer-forward' | 'offer-back';

interface DisplayedRoute {
  pathname: string;
  element: ReactNode;
}

interface MainRouterContext {
  location: Location;
  navigationType: NavigationType;
}

function isOfferPath(pathname: string): boolean {
  return pathname.startsWith('/offer/');
}

function readNavigationIndex(): number | null {
  if (typeof window.navigation === 'undefined') {
    return null;
  }

  return window.navigation.currentEntry?.index ?? null;
}

function resolveRouteTransitionType(
  previousPathname: string,
  nextPathname: string,
  navigationType: NavigationType,
  previousEntryIndex: number | null,
  currentEntryIndex: number | null,
): RouteTransitionType | null {
  const touchesOffer = isOfferPath(previousPathname) || isOfferPath(nextPathname);

  if (!touchesOffer) {
    return null;
  }

  if (navigationType === NavigationType.Push || navigationType === NavigationType.Replace) {
    return 'offer-forward';
  }

  if (previousEntryIndex === null || currentEntryIndex === null) {
    return null;
  }

  if (currentEntryIndex > previousEntryIndex) {
    return 'offer-forward';
  }

  if (currentEntryIndex < previousEntryIndex) {
    return 'offer-back';
  }

  return null;
}

function useAnimatedOutlet(): DisplayedRoute {
  const outlet = useOutlet();
  const location = useLocation();
  const navigationType = useNavigationType();

  const [displayed, setDisplayed] = useState<DisplayedRoute>(() => ({
    pathname: location.pathname,
    element: outlet,
  }));

  const lastEntryIndexRef = useRef<number | null>(readNavigationIndex());

  if (location.pathname === displayed.pathname && displayed.element !== outlet) {
    setDisplayed({pathname: displayed.pathname, element: outlet});
  }

  useEffect(() => {
    if (location.pathname === displayed.pathname) {
      return undefined;
    }

    const currentEntryIndex = readNavigationIndex();
    const transitionType = resolveRouteTransitionType(
      displayed.pathname,
      location.pathname,
      navigationType,
      lastEntryIndexRef.current,
      currentEntryIndex,
    );

    lastEntryIndexRef.current = currentEntryIndex;

    const swapTask = window.setTimeout(() => {
      startTransition(() => {
        if (transitionType !== null) {
          addTransitionType(transitionType);
        }

        setDisplayed({pathname: location.pathname, element: outlet});
      });
    }, 0);

    return () => {
      window.clearTimeout(swapTask);
    };
  }, [location, displayed.pathname, outlet, navigationType]);

  return displayed;
}

function useScrollPositionMemory(displayed: DisplayedRoute, frozenMainContext: MainRouterContext) {
  const location = useLocation();
  const navigationType = useNavigationType();

  const scrollPositionsRef = useRef(new Map<string, number>());
  const locationRef = useRef(location);
  const displayedRef = useRef(displayed);
  const lastDisplayedPathnameRef = useRef(displayed.pathname);

  useLayoutEffect(() => {
    locationRef.current = location;
    displayedRef.current = displayed;
  }, [location, displayed]);

  useEffect(() => {
    function handleScroll() {
      if (displayedRef.current.pathname !== locationRef.current.pathname) {
        return;
      }

      const currentKey = locationRef.current.key;

      scrollPositionsRef.current.set(currentKey, window.scrollY);

      if (locationRef.current.pathname === MAIN_PATH) {
        saveMainSnapshot(currentKey, window.scrollY);
      }
    }

    window.addEventListener('scroll', handleScroll, {passive: true});
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  useLayoutEffect(() => {
    const leftMain = lastDisplayedPathnameRef.current === MAIN_PATH && displayed.pathname !== MAIN_PATH;

    lastDisplayedPathnameRef.current = displayed.pathname;

    if (!leftMain || frozenMainContext.location.pathname !== MAIN_PATH) {
      return;
    }

    saveMainSnapshot(
      frozenMainContext.location.key,
      scrollPositionsRef.current.get(frozenMainContext.location.key) ?? 0,
    );
  }, [displayed, frozenMainContext]);

  useLayoutEffect(() => {
    if (navigationType !== NavigationType.Pop) {
      return;
    }

    const savedScrollY = scrollPositionsRef.current.get(location.key);

    if (savedScrollY !== undefined) {
      window.scrollTo(0, savedScrollY);
    }
  }, [displayed, location, navigationType]);
}

function OfferOnlineRecovery() {
  const dispatch = useAppDispatch();
  const isOnline = useOnlineStatus();
  const location = useLocation();
  const navigation = useNavigation();
  const {revalidate, state: revalidationState} = useRevalidator();
  const offerStatus = useAppSelector(selectOfferStatus);
  const nearbyStatus = useAppSelector(selectNearbyStatus);
  const reviewsStatus = useAppSelector(selectReviewsStatus);
  const currentOfferId = useAppSelector((state) => selectCurrentOffer(state)?.id ?? null);

  const isOfferLocation = location.pathname.startsWith('/offer/');
  const navigationTargetPath = navigation.state === 'loading' ? navigation.location.pathname : '';
  const navigationTargetKey = navigation.state === 'loading' ? navigation.location.key : '';
  const isNavigatingToOffer = navigationTargetPath.startsWith('/offer/');
  const hasOfferError =
    offerStatus === 'error' ||
    (offerStatus === 'success' && (nearbyStatus === 'error' || reviewsStatus === 'error'));

  const retryFailedOfferRequests = useCallback(() => {
    if (offerStatus === 'error') {
      void revalidate();
      return;
    }

    if (currentOfferId === null) {
      return;
    }

    if (nearbyStatus === 'error') {
      void dispatch(fetchNearbyOffers({offerId: currentOfferId}));
    }

    if (reviewsStatus === 'error') {
      void dispatch(fetchReviews({offerId: currentOfferId}));
    }
  }, [currentOfferId, dispatch, nearbyStatus, offerStatus, revalidate, reviewsStatus]);

  const wasOnlineRef = useRef(isOnline);
  const pendingRecoveryKeyRef = useRef<string | null>(null);
  const recoveryTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (recoveryTimerRef.current !== null) {
        window.clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    if (recoveryTimerRef.current !== null) {
      window.clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }

    const wasOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;

    if (!wasOnline && isOnline) {
      if (isNavigatingToOffer) {
        pendingRecoveryKeyRef.current = navigationTargetKey;
        return;
      }

      if (isOfferLocation && hasOfferError) {
        pendingRecoveryKeyRef.current = null;

        if (typeof document.startViewTransition === 'function') {
          recoveryTimerRef.current = window.setTimeout(() => {
            recoveryTimerRef.current = null;
            retryFailedOfferRequests();
          }, OFFER_RECOVERY_DELAY_MS);
        } else {
          retryFailedOfferRequests();
        }
      }

      return;
    }

    const pendingKey = pendingRecoveryKeyRef.current;

    if (pendingKey === null) {
      return;
    }

    if (isNavigatingToOffer) {
      if (navigationTargetKey !== pendingKey) {
        pendingRecoveryKeyRef.current = null;
      }

      return;
    }

    if (location.key === pendingKey && isOfferLocation && hasOfferError && isOnline) {
      pendingRecoveryKeyRef.current = null;
      retryFailedOfferRequests();
      return;
    }

    pendingRecoveryKeyRef.current = null;
  }, [
    isOnline,
    isOfferLocation,
    location.key,
    isNavigatingToOffer,
    navigationTargetKey,
    hasOfferError,
    retryFailedOfferRequests,
    revalidationState,
  ]);

  return null;
}

function AppLayoutContent({mainSlot}: {mainSlot?: ReactNode}) {
  const dispatch = useAppDispatch();
  const authInfo = useAppSelector(selectAuthInfo);
  const verifiedToken = useAppSelector(selectVerifiedToken);
  const isAuthorized = authInfo !== null;
  const favoriteIds = useAppSelector(selectFavoriteIds);

  const favoritesCount = useOptimisticFavoritesCount(favoriteIds);

  const isOnline = useOnlineStatus();

  const location = useLocation();
  const navigationType = useNavigationType();
  const displayed = useAnimatedOutlet();
  const isMainDisplayed = displayed.pathname === MAIN_PATH;

  const liveContext = useMemo<MainRouterContext>(
    () => ({location, navigationType}),
    [location, navigationType],
  );
  const isMainRouteActive = location.pathname === MAIN_PATH;
  const [frozenMainContext, setFrozenMainContext] = useState<MainRouterContext>(liveContext);

  if (isMainRouteActive && frozenMainContext.location !== location) {
    setFrozenMainContext(liveContext);
  }

  const mainRouterContext = isMainRouteActive ? liveContext : frozenMainContext;

  useScrollPositionMemory(displayed, frozenMainContext);

  useEffect(() => {
    void dispatch(checkAuth());
  }, [dispatch]);

  useEffect(() => {
    void dispatch(fetchOffers());
  }, [dispatch, isAuthorized]);

  const isCheckingAuth = useAppSelector(selectIsCheckingAuth);
  const authCheckError = useAppSelector(selectAuthCheckError);
  const isSessionKnown =
    !isCheckingAuth && authCheckError === null && verifiedToken === readToken();

  const mainElement =
    mainSlot === undefined ? null : (
      <RouterLocationContext value={mainRouterContext}>
        {mainSlot}
      </RouterLocationContext>
    );

  const sessionScreen = authCheckError !== null ? (
    <main className="page__main">
      <div className="container">
        <title>Six Cities</title>
        <RequestError
          text={authCheckError}
          onRetry={() => {
            void dispatch(checkAuth());
          }}
        />
      </div>
    </main>
  ) : (
    <main className="page__main">
      <div className="container">
        <title>Six Cities</title>
        <PageLoader text="Checking your session…" />
      </div>
    </main>
  );

  return (
    <>
      <OfferOnlineRecovery />
      <Icons />
      <div className="page">
        {!isOnline ? (
          <div className="offline-bar" role="status">
            <svg className="offline-bar__icon" aria-hidden="true">
              <use href="#icon-alert" />
            </svg>
            {OFFLINE_BANNER_TEXT}
          </div>
        ) : null}
        <Header
          auth={authInfo}
          favoritesCount={favoritesCount}
          onSignOut={() => {
            void dispatch(logout());
          }}
        />
        <div className="page__routes">
          {isSessionKnown ? (
            <>
              <Activity mode={isMainDisplayed ? 'visible' : 'hidden'}>
                {mainElement}
              </Activity>
              <ViewTransition
                name="route"
                key={displayed.pathname}
                enter={ROUTE_ENTER_CLASSES}
                exit={ROUTE_EXIT_CLASSES}
                update={NO_TRANSITION_CLASSES}
              >
                <div className="page__route">
                  {isMainDisplayed ? null : displayed.element}
                </div>
              </ViewTransition>
            </>
          ) : sessionScreen}
        </div>
        <Footer />
      </div>
      <ScrollRestoration />
    </>
  );
}

export function AppLayout({
  mainSlot,
  store = appStore,
}: {
  mainSlot?: ReactNode;
  store?: AppStore;
}) {
  return (
    <Provider store={store}>
      <OptimisticFavoritesProvider>
        <AppLayoutContent mainSlot={mainSlot} />
      </OptimisticFavoritesProvider>
    </Provider>
  );
}
