import {Navigate, useParams} from 'react-router';
import {useEffect, useRef, useState} from 'react';
import {addTransitionType, startTransition} from 'react';
import type {ReactNode} from 'react';
import type {RouteObject} from 'react-router';
import {FavoritesPage, selectVisibleFavoriteOffers} from '@/pages/favorites';
import {LoginPage} from '@/pages/login';
import {MainPage} from '@/pages/main';
import {NotFoundPage} from '@/pages/not-found';
import {OfferPage} from '@/pages/offer';
import {AppLayout} from '@/app/ui/app-layout';
import {useOfferLoader} from '@/hooks/use-offer-loader/use-offer-loader';
import {useOptimisticFavoriteIntents} from '@/hooks/use-optimistic-favorite/use-optimistic-favorite';
import {selectOffersByCity} from '@/app/store/catalog-selectors';
import {PageLoader, RequestError} from '@/shared/ui/page-states/page-states';
import {
  changeCity,
  fetchFavorites,
  fetchOffers,
  selectAuthInfo,
  selectCatalogStatus,
  selectCityName,
  selectFavoriteIds,
  selectFavoritesList,
  selectFavoritesStatus,
} from '@/app/store';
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

// Адаптер страницы предложения (H2): читает `:id` из адреса и грузит
// предложение, соседей и отзывы через useOfferLoader. Отмена гонок,
// автоповторы и статусы - внутри хука; здесь только выбор экрана:
// загрузка - спиннер, 404 - экран 404, сетевой сбой - сообщение и кнопка
// «Повторить».
function OfferRoute() {
  const {id} = useParams();
  const isAuthorized = useAppSelector((state) => selectAuthInfo(state) !== null);
  const loader = useOfferLoader(id ?? '');

  if (loader.status === 'idle' || loader.status === 'loading') {
    return (
      <RouteStateScreen>
        <PageLoader text="Loading offer…" />
      </RouteStateScreen>
    );
  }

  if (loader.status === 'not-found') {
    return <NotFoundPage />;
  }

  if (loader.status === 'error') {
    return (
      <RouteStateScreen>
        <RequestError text={loader.error ?? undefined} onRetry={loader.retry} />
      </RouteStateScreen>
    );
  }

  const offer = loader.offer;

  if (offer === null) {
    return <NotFoundPage />;
  }

  return (
    <OfferPage
      offer={offer}
      reviews={loader.reviews}
      nearbyOffers={loader.nearby}
      reviewsStatus={loader.reviewsStatus}
      nearbyStatus={loader.nearbyStatus}
      onSectionRetry={loader.retry}
      isAuthorized={isAuthorized}
    />
  );
}

// Направление анимации смены города (M3): вперёд или назад по порядку
// вкладок. Один и тот же город - no-op (подписка это проверяет раньше).
type CityTransitionType = 'city-forward' | 'city-back';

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
// startTransition. Список отображаемого города выбирается из тех же
// данных Redux - без дублирования.
//
// Этап 7: каталог приходит с сервера. Пока он не загружен - спиннер;
// когда сервер недоступен и данных нет - экран ошибки с «Try again».
// Уже показанный список не сменяется спиннером при фоновой перезагрузке
// (например, после входа): данные на экране честнее пустого мигания.
function MainRoute() {
  const store = useAppStore();
  const dispatch = useAppDispatch();
  const selectedCityName = useAppSelector(selectCityName);
  const catalogStatus = useAppSelector(selectCatalogStatus);

  const [displayedCityName, setDisplayedCityName] = useState(selectedCityName);
  const displayedCityNameRef = useRef(displayedCityName);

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
      cityNames={CITY_NAMES}
      selectedCityName={selectedCityName}
      displayedCity={displayedCity}
      offers={cityOffers}
      onCityChange={(cityName) => {
        dispatch(changeCity(cityName));
      }}
    />
  );
}

// Избранное: данные всегда с сервера отдельным запросом (GET /favorite),
// поэтому грузит сам маршрут, а не страница. Видимый список строится по
// оптимистичному представлению (как счётчик шапки): удалённая карточка
// исчезает сразу, не дожидаясь подтверждения. Приватность - PrivateRoute.
function FavoritesRoute() {
  const dispatch = useAppDispatch();
  const favoriteIds = useAppSelector(selectFavoriteIds);
  const list = useAppSelector(selectFavoritesList);
  const status = useAppSelector(selectFavoritesStatus);
  const intents = useOptimisticFavoriteIntents();

  useEffect(() => {
    void dispatch(fetchFavorites());
  }, [dispatch]);

  const visibleOffers = selectVisibleFavoriteOffers(list, favoriteIds, intents);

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
// в момент создания, а не на этапе импорта модуля.
export function getAppRoutes(): RouteObject[] {
  return [
    {
      element: <AppLayout />,
      children: [
        {
          path: '/',
          caseSensitive: true,
          element: <MainRoute />,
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
        {path: '/offer/:id', caseSensitive: true, element: <OfferRoute />},
        {path: '*', element: <NotFoundPage />},
      ],
    },
  ];
}
