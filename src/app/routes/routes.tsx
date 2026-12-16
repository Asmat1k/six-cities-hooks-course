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

// Маршруты приложения (React Router 8, Data Mode): `/`, `/login`,
// `/favorites`, `/offer/:id` и `*` -> 404. Именованные маршруты объявлены
// caseSensitive: регистр адреса имеет значение, `/LOGIN` или `/OFFER/1`
// не совпадают с маршрутами и попадают на экран 404, как прочие неизвестные
// адреса.
//
// Этап 7: слой app соединяет сервер и страницы. Главная и избранное
// читают данные из Redux (их наполняют thunk-и), страница предложения
// грузится через useOfferLoader (H2): статусы, отмена, автоповтор и
// экран 404 по несуществующему id. Приватность и обратный guard - по
// настоящему состоянию сессии из Redux.
//
// M6 (этап 9): главная НЕ принадлежит таблице маршрутов - каркас держит
// её отдельным стабильным слотом под <Activity>, поэтому при уходе на
// предложение она не размонтируется, а скрывается. Совпадение `/` нужно
// роутеру (ключи записей истории, ScrollRestoration), поэтому маршрут-слот
// отрисовывает пустое дерево: экраном главную рисует слот каркаса.
// Пока главная скрыта, её контекст маршрутизатора заморожен (каркас,
// app-layout.tsx): URL предложения не подменяет её sort/q, и дерево
// не перерисовывается на чужих переходах.

const LOGIN_PATH = '/login';
const MAIN_PATH = '/';

// Служебный экран маршрута: состояния загрузки и ошибки лежат в том же
// каркасе, что и страницы, - `.page__main` с контейнером и общим `<title>`.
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

// Приватный маршрут: гостю вместо дерева избранного возвращается редирект
// на `/login` (replace - без записи в истории), список не рендерится.
// Пока идёт проверка сеанса, маршруты вовсе не монтируются (AppLayout),
// так что вошедший с токеном не успевает получить ложный редирект.
function PrivateRoute({children}: {children: ReactNode}) {
  const auth = useAppSelector(selectAuthInfo);

  return auth !== null ? children : <Navigate to={LOGIN_PATH} replace />;
}

// Обратный guard: авторизованному `/login` не показывается - его возвращает
// на главную вместо формы входа.
function GuestRoute({children}: {children: ReactNode}) {
  const auth = useAppSelector(selectAuthInfo);

  return auth !== null ? <Navigate to={MAIN_PATH} replace /> : children;
}

// Маршрут-слот главной (M6): совпадение `/` нужно роутеру, но экраном
// главной управляет каркас - смонтированное дерево живёт в его стабильном
// слоте и переживает переходы на предложение, вход и избранное.
function MainSlotRoute() {
  return null;
}

// Первая загрузка маршрута предложения (M8): открыли /offer/:id по прямой
// ссылке - router показывает HydrateFallback, пока loader грузит данные.
function OfferHydrateFallback() {
  return (
    <RouteStateScreen>
      <PageLoader text="Loading offer…" />
    </RouteStateScreen>
  );
}

// Ошибка маршрута предложения (M8): 404 - общий экран 404 без смены URL;
// сетевой сбой/5xx - экран ошибки с «Try again», который перезапускает
// loader через revalidate().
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

// Страница предложения получает данные из loader маршрута (M8, этап 11):
// loader вызывает thunk-и Redux и передаёт им отмену request.signal.
// Отображаемый снимок - loaderData до коммита перехода и live Redux после
// него: избранное, новый отзыв и прочие подтверждённые изменения сразу
// видны на странице. При переходе между предложениями старый экран остаётся
// с индикатором useNavigation до прихода нового loaderData.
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

  // H10: в историю попадает только успешно показанное предложение; эффект
  // зависит от id, поэтому повторная загрузка/ревалидация того же маршрута
  // историю не трогает.
  useEffect(() => {
    if (shownOfferId !== null) {
      addRecentlyViewed(shownOfferId);
    }
  }, [shownOfferId, addRecentlyViewed]);

  // Индикатор перехода между предложениями (M8): useNavigation.state.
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

// Снимок применяется только к своей выдаче: сортировка и поиск записи
// уже восстановлены из URL и обязаны совпасть с снимком - иначе это
// память чужого состояния, и восстановление начнётся с первой порции.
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

// Направление анимации смены города (M3): вперёд или назад по порядку
// вкладок. Один и тот же город - no-op (подписка это проверяет раньше).
type CityTransitionType = 'city-forward' | 'city-back';

// Параметры монтирования дерева MainPage (MainRoute): ключ записи истории
// и восстановленные город/порции/прокрутка (есть - только у монтирования
// по решению POP-возврата). Смена любого из них перемонтирует страницу с
// новыми initial-значениями.
interface MainViewEntry {
  locationKey: string;
  // Счётчик восстановлений: монтирование со снимком обязано сменить key,
  // даже если прежнее дерево монтировалось на ту же запись, - его текущее
  // состояние принадлежит уже другой выдаче.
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

// Главная в состоянии «выбранное в Redux, отображаемое анимировано»
// (M3). Клик по вкладке меняет город в store срочно (вкладка подсвечивается
// сразу), а содержимое переводится на новый город переходным обновлением:
// подписка читает свежий снапшот store, помечает переход типом
// city-forward / city-back и обновляет отображаемую проекцию внутри
// startTransition. Список отображаемого города выбирается мемоизированным
// селектором каталога - без дублирования.
//
// Этап 7: каталог приходит с сервера. Пока он не загружен - спиннер;
// когда сервер недоступен и данных нет - экран ошибки с «Try again».
// Уже показанный список не сменяется спиннером при фоновой перезагрузке
// (например, после входа): данные на экране честнее пустого мигания.
//
// H7 + M6: смонтированное дерево главной принадлежит ОДНОЙ записи
// истории (trackedEntryKey). Обычные переходы меняют URL - список
// следует адресу, порции сбрасывает usePagedList по resetKey. POP на
// запись, которой дерево не держит (возврат «назад», старт приложения
// со страницы предложения), решается здесь до первого коммита списка:
// снимок записи восстанавливает город, порции и прокрутку; записям без
// снимка список стартует с первой порции. POP на СВОЮ запись ничего не
// трогает: дерево главной пережило уход скрытым (M6), порции и поиск
// на месте, прокрутку возвращает каркас.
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

  // Запись истории, чьё представление держит смонтированное дерево. Это
  // состояние (а не ref): решение POP-возврата читается в рендере, а
  // обычные переходы назначают новую запись рендер-фазой - паттерн
  // «adjusting state during render», без каскадных эффектов.
  const [trackedEntryKey, setTrackedEntryKey] = useState(location.key);

  // Параметры монтирования дерева MainPage: ключ записи и восстановленные
  // город/порции/прокрутка (есть - только у восстановленного монтирования).
  const [viewEntry, setViewEntry] = useState<MainViewEntry>(() => ({
    locationKey: location.key,
    restoreSerial: 0,
  }));

  // Отображаемый город (M3) стартует выбранным в Redux.
  const [displayedCityName, setDisplayedCityName] = useState(selectedCityName);
  const displayedCityNameRef = useRef(displayedCityName);

  // POP на запись, которой дерево не держит: решение восстановления
  // принимается при рендере (паттерн «adjusting state during render») -
  // первый же коммит списка принадлежит восстанавливаемой выдаче. POP на
  // СВОЮ запись ничего не решает: дерево пережило уход скрытым (M6).
  if (trackedEntryKey !== location.key) {
    if (navigationType === NavigationType.Pop) {
      // Снимок записи - только своей выдачи (sort/q из URL совпадают).
      const restoredSnapshot = matchSnapshotToView(
        readMainSnapshot(location.key),
        sortValue,
        query,
      );

      // Восстановление со снимком монтирует дерево ЗАНОВО: serial в key
      // гарантирует перемонтирование даже тогда, когда прежнее дерево
      // монтировалось на ту же запись (его состояние - уже чужой выдачи).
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

      // Город восстановленной записи - в отображаемое состояние синхронно:
      // список первой отрисовки уже принадлежит восстанавливаемой выдаче.
      if (nextEntry.cityName !== undefined && displayedCityName !== nextEntry.cityName) {
        setDisplayedCityName(nextEntry.cityName);
      }
    }

    // Обычный переход: дерево главной вслед за адресом держит новую запись.
    setTrackedEntryKey(location.key);
  }

  // Город восстановленной записи - в Redux синхронно, до отрисовки:
  // вкладка и состояние согласованы с первого кадра возврата. Ref
  // обновляется здесь же - подписка анимации (M3) не должна принять
  // восстановление за смену города пользователем.
  useLayoutEffect(() => {
    if (viewEntry.cityName !== undefined) {
      displayedCityNameRef.current = viewEntry.cityName;
      dispatch(changeCity(viewEntry.cityName));
    }
  }, [dispatch, viewEntry.cityName]);

  // Анимация смены города (M3): срочное обновление вкладки, переходное -
  // содержимого с типом направления по порядку городов.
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
  // Выдача отображаемого города: мемоизированный селектор каталога (этап 9).
  const cityOffers = useAppSelector((state) => selectOffersByCity(state, displayedCityName));
  // Полный каталог для «Recently viewed» (H10): история хранит ID из всех
  // городов, а не только из текущей выдачи.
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
      // Ключ записи: перемонтировать страницу нужно только решению
      // восстановления - обычные переходы переиспользуют дерево (M6).
      // Ключ монтирования: обычные переходы его не меняют (дерево
      // переиспользуется, M6), а решение восстановления - меняет
      // счётчиком, чтобы initial-порции и прокрутка применились заново.
      key={`${viewEntry.locationKey}:${String(viewEntry.restoreSerial)}`}
      cityNames={CITY_NAMES}
      selectedCityName={selectedCityName}
      displayedCity={displayedCity}
      offers={cityOffers}
      allOffers={allOffers}
      restoredPortions={viewEntry.portionsCount}
      restoredScrollY={viewEntry.scrollY}
      // Стабильная функция модуля: снимок представления пишет страница
      // после каждого своего коммита, каркас хранит его по ключу записи.
      onMainViewChange={saveMainViewDetails}
      onCityChange={(cityName) => {
        dispatch(changeCity(cityName));
      }}
    />
  );
}

// Избранное: данные всегда с сервера отдельным запросом (GET /favorite),
// поэтому грузит сам маршрут, а не страница. Видимый список строится по
// подтверждённому состоянию Redux (H9/M5): иконка на карточке
// оптимистична, а карточка исчезает после подтверждения POST. Приватность -
// PrivateRoute.
function FavoritesRoute() {
  const dispatch = useAppDispatch();
  const favoriteIds = useAppSelector(selectFavoriteIds);
  const list = useAppSelector(selectFavoritesList);
  const status = useAppSelector(selectFavoritesStatus);

  useEffect(() => {
    void dispatch(fetchFavorites());
  }, [dispatch]);

  const visibleOffers = selectVisibleFavoriteOffers(list, favoriteIds);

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

// Рабочая таблица маршрутов: `getAppRoutes()` вызывается при создании
// роутера (браузерного или тестового), поэтому данные и guard-ы читаются
// в момент создания, а не на этапе импорта модуля. Главная передаётся
// каркасу стабильным элементом (M6): её монтирует и прячет сам каркас,
// а маршрут `/` в таблице остаётся пустым слотом.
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
