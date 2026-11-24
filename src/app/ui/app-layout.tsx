import {ScrollRestoration, useLocation, useNavigationType, useOutlet} from 'react-router';
import {NavigationType} from 'react-router';
import {Provider} from 'react-redux';
import {useEffect, useLayoutEffect, useRef, useState, startTransition, addTransitionType} from 'react';
import type {ViewTransitionClassPerType} from 'react';
import {ViewTransition} from 'react';
import type {ReactNode} from 'react';
import {
  checkAuth,
  fetchOffers,
  logout,
  selectAuthInfo,
  selectFavoriteIds,
  selectVerifiedToken,
} from '@/app/store';
import {appStore} from '@/app/store';
import {useAppDispatch, useAppSelector} from '@/app/store/hooks';
import {readToken} from '@/shared/api/token';
import {Icons} from '@/shared/ui/icons/icons';
import {
  OptimisticFavoritesProvider,
  useOptimisticFavoritesCount,
} from '@/hooks/use-optimistic-favorite/use-optimistic-favorite';
import {PageLoader} from '@/shared/ui/page-states/page-states';
import {Footer} from './footer';
import {Header} from './header';

// Каркас приложения: SVG-спрайт, контейнер `.page`, шапка, анимируемое
// маршрутное содержимое и подвал. `ScrollRestoration` один на всё
// приложение: SPA-переход открывает новый экран с верхней точки, а «Назад»
// возвращает сохранённую позицию прокрутки исходной страницы.
//
// Этап 7: сессия и данные - с сервера. При старте проверяется сеанс
// (GET /login по токену из localStorage) и грузится каталог (GET /offers);
// пока идёт проверка, маршруты не монтируются - приватный маршрут не
// успеет отправить гостя на /login до ответа сервера. Шапка живёт на
// Redux: email, число избранного и «Sign out» видны на всех страницах.
// Каталог перезагружается при смене состояния сеанса: флаги isFavorite
// сервер размечает для текущего пользователя.
//
// M3: смена экрана предложения анимируется через React ViewTransition.
// Отображаемый useOutlet переводится на новый pathname ТОЛЬКО переходным
// обновлением с типом offer-forward / offer-back (классы по типу); правки
// query (поиск, сортировка) состояние не трогают вовсе - тот же экран
// перечитывает свежие параметры из контекста роутера срочным рендером.
// Переходы без участия предложения идут той же дорогой, но без типа -
// классы 'none', видимой анимации нет. Собственный механизм React Router
// (viewTransition, useViewTransitionState) не используется: в React Router
// 8.5 он устарел.
//
// Направление POP-перехода определяется индексами записей Navigation API
// (`window.navigation.currentEntry.index`): Back - назад, Forward - вперёд;
// произвольный POP не считается «назад» автоматически. Если API недоступен
// или индекс не изменился - тип не проставляется, навигация без анимации.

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
    // Предложение не участвует: login, избранное, 404 - без маршрутной
    // анимации (переход будет без типа, классы 'none').
    return null;
  }

  if (navigationType === NavigationType.Push || navigationType === NavigationType.Replace) {
    // Обычное открытие - вперёд.
    return 'offer-forward';
  }

  // POP: направление по индексам записей. Если Navigation API недоступен
  // или индексы не изменились - не угадываем, анимации не будет.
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

// Отображаемый outlet: переводится на новый pathname переходным
// обновлением; тип offer-forward / offer-back добавляется только когда
// переход участвует со страницей предложения.
function useAnimatedOutlet(): DisplayedRoute {
  const outlet = useOutlet();
  const location = useLocation();
  const navigationType = useNavigationType();

  const [displayed, setDisplayed] = useState<DisplayedRoute>(() => ({
    pathname: location.pathname,
    element: outlet,
  }));

  // Индекс записи Navigation API на момент последней СМЕНЫ МАРШРУТА. Читается
  // только в ветке смены pathname: во время коммита перехода (внутри update
  // колбэка браузерного ViewTransition) navigation.currentEntry отдаёт
  // устаревший индекс, и обновление здесь затирало бы направление для
  // следующего POP. В ветке правок query индекс не нужен вовсе.
  const lastEntryIndexRef = useRef<number | null>(readNavigationIndex());

  useEffect(() => {
    if (location.pathname === displayed.pathname) {
      // Правки query: состояние не меняется, экран тот же; свежие
      // useSearchParams/useLocation приходят через контекста роутера.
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

    // Переход на новый экран запускается отдельной задачей, а не сразу из
    // этого эффекта. Коммит роутера при POP идёт из события popstate, и
    // переход, запланированный в той же волне, получает смешанные с ним
    // приоритеты - React тогда не включает браузерный ViewTransition вовсе
    // (проверено на «назад» со страницы предложения: переход коммитился, но
    // без анимации). Свежая задача даёт переходу чистые transition-полосы;
    // задержка в один такт события на глаз не видна.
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

// Восстановление прокрутки после переходной смены экрана. ScrollRestoration
// применяет сохранённую позицию на коммите адреса - когда отображаемый
// outlet ещё старый, и браузер зажимает высоту старой страницы. После
// перехода на новый экран позиция повторно применяется уже против нового
// DOM. Позицию пишет слушатель scroll - только пока экран соответствует
// адресу: «промежуточные» прокрутки во время перехода не сохраняются.
function useScrollPositionMemory(displayed: DisplayedRoute) {
  const location = useLocation();
  const navigationType = useNavigationType();

  const scrollPositionsRef = useRef(new Map<string, number>());
  const locationRef = useRef(location);
  const displayedRef = useRef(displayed);

  useLayoutEffect(() => {
    locationRef.current = location;
    displayedRef.current = displayed;
  }, [location, displayed]);

  useEffect(() => {
    function handleScroll() {
      if (displayedRef.current.pathname !== locationRef.current.pathname) {
        return;
      }

      scrollPositionsRef.current.set(locationRef.current.key, window.scrollY);
    }

    window.addEventListener('scroll', handleScroll, {passive: true});
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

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

function AppLayoutContent() {
  const dispatch = useAppDispatch();
  const authInfo = useAppSelector(selectAuthInfo);
  const verifiedToken = useAppSelector(selectVerifiedToken);
  const isAuthorized = authInfo !== null;
  const favoriteIds = useAppSelector(selectFavoriteIds);

  // Счётчик шапки - оптимистичный (H9): меняется мгновенно вместе с
  // нажатием кнопки на любой странице и откатывается при ошибке.
  const favoritesCount = useOptimisticFavoritesCount(favoriteIds);

  const displayed = useAnimatedOutlet();
  useScrollPositionMemory(displayed);

  // Проверка сеанса при старте: по токену из localStorage (GET /login).
  // Без токена thunk завершается гостем без единого запроса.
  useEffect(() => {
    void dispatch(checkAuth());
  }, [dispatch]);

  // Каталог предложений: грузится при старте и перечитывается при смене
  // состояния сеанса - флаги isFavorite сервер размечает по токену.
  useEffect(() => {
    void dispatch(fetchOffers());
  }, [dispatch, isAuthorized]);

  // Сеансу можно верить, когда подтверждён именно ТЕКУЩИЙ токен
  // (проверка при старте, вход или выход). Пока токен другой или его
  // никто не проверял - маршруты ждут: приватный экран не должен успеть
  // отправить вошедшего на /login до ответа сервера.
  const isSessionKnown = verifiedToken === readToken();

  return (
    <>
      <Icons />
      <div className="page">
        <Header
          auth={authInfo}
          favoritesCount={favoritesCount}
          onSignOut={() => {
            void dispatch(logout());
          }}
        />
        <ViewTransition
          name="route"
          key={displayed.pathname}
          enter={ROUTE_ENTER_CLASSES}
          exit={ROUTE_EXIT_CLASSES}
          update={NO_TRANSITION_CLASSES}
        >
          {isSessionKnown ? (
            displayed.element
          ) : (
            <main className="page__main">
              <div className="container">
                <title>Six Cities</title>
                <PageLoader text="Checking your session…" />
              </div>
            </main>
          )}
        </ViewTransition>
        <Footer />
      </div>
      <ScrollRestoration />
    </>
  );
}

export function AppLayout() {
  // Провайдер здесь же: сам каркас (шапка, счётчик избранного, статусы
  // сеанса) тоже читает Redux, а не только дочерние маршруты. Внутри -
  // общий оптимистичный слой H9: карточки, страница предложения и
  // счётчик шапки делят одну очередь.
  return (
    <Provider store={appStore}>
      <OptimisticFavoritesProvider>
        <AppLayoutContent />
      </OptimisticFavoritesProvider>
    </Provider>
  );
}
