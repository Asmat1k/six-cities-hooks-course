import {ScrollRestoration, UNSAFE_LocationContext as RouterLocationContext, useLocation, useNavigation, useNavigationType, useOutlet, useRevalidator} from 'react-router';
import {NavigationType} from 'react-router';
import type {Location} from 'react-router';
import {Provider} from 'react-redux';
import {
  Activity,
  useEffect,
  useLayoutEffect,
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
  fetchOffers,
  logout,
  selectAuthInfo,
  selectFavoriteIds,
  selectIsCheckingAuth,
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
import {PageLoader} from '@/shared/ui/page-states/page-states';
import {Footer} from './footer';
import {Header} from './header';

// Каркас приложения: SVG-спрайт, контейнер `.page`, плашка сети (H11),
// шапка, анимируемое маршрутное содержимое и подвал. `ScrollRestoration`
// один на всё приложение: SPA-переход открывает новый экран с верхней
// точки, а «Назад» возвращает сохранённую позицию прокрутки исходной
// страницы.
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
// Отображаемое useOutlet переводится на новый pathname ТОЛЬКО переходным
// обновлением с типом offer-forward / offer-back (классы по типу); правки
// query (поиск, сортировка) состояние не трогают вовсе - тот же экран
// перечитывает свежие параметры из контекста роутера срочным рендером.
// Переходы без участия предложения идут той же дорогой, но без типа -
// классы 'none', видимой анимации нет. Собственный механизм React Router
// (viewTransition, useViewTransitionState) не используется: в React Router
// 8.5 он устарел.
//
// M6 (этап 9): главная живёт в каркасе СТАБИЛЬНЫМ слотом под
// <Activity mode="hidden">, а не в таблице маршрутов. Уход на предложение
// её не размонтирует - скрывает: состояние (город, поиск, порции H7,
// наведённая карточка) и DOM переживают переход, эффекты (карта H5,
// IntersectionObserver H7) остановлены. Пока главная скрыта, её контекст
// маршрутизатора ЗАМОРОЖЕН: URL предложения не подменяет sort/q главной,
// и дерево не перерисовывается на чужих переходах. Возврат «назад» просто
// снимает скрытие - без отрисовки с нуля.
//
// Направление POP-перехода определяется индексами записей Navigation API
// (`window.navigation.currentEntry.index`): Back - назад, Forward - вперёд;
// произвольный POP не считается «назад» автоматически. Если API недоступен
// или индекс не изменился - тип не проставляется, навигация без анимации.

const MAIN_PATH = '/';
const OFFLINE_BANNER_TEXT = 'Нет соединения';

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

// Контекст маршрутизатора для слота главной: то, что читают его
// useLocation / useSearchParams / useNavigationType.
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

  // Тот же адрес, но другой outlet: первая загрузка маршрута с loader (M8)
  // сменила HydrateFallback/errorElement на страницу, не меняя pathname.
  // Синхронное состояние рендер-фазой, как в MainRoute, без кадра старого
  // экрана и без setState в эффекте.
  if (location.pathname === displayed.pathname && displayed.element !== outlet) {
    setDisplayed({pathname: displayed.pathname, element: outlet});
  }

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

// Восстановление прокрутки после переходной смены экрана. Позицию пишет
// слушатель scroll - только пока экран соответствует адресу:
// «промежуточные» прокрутки во время перехода не сохраняются.
//
// H7: пока на экране главная, вместе с позицией пишется и снимок её
// состояния (город/сортировка/поиск/порции) - по нему «назад» вернёт те
// же порции и то же место. Финальный снимок записи пишется при уходе
// с главной (M6: не размонтированием, а скрытием): порции могли вырасти
// после последнего события прокрутки, а позиция берётся из памяти
// прокрутки записи - window к этому моменту уже сброшена новым экраном,
// и читать её было бы ошибкой (можно затереть верный снимок нулём).
//
// POP-возврат применяется здесь ПОСЛЕ переходной смены экрана - когда
// отображаемое дерево соответствует записи: для главной (M6) это коммит
// снятия скрытия с уже готовым DOM восстановленных порций.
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

      // Главная на экране: снимок для «назад» (H7) - представление
      // страницы уже лежит в памяти записей (saveMainViewDetails).
      if (locationRef.current.pathname === MAIN_PATH) {
        saveMainSnapshot(currentKey, window.scrollY);
      }
    }

    window.addEventListener('scroll', handleScroll, {passive: true});
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  // Уход с главной: финальный снимок записи истории (H7). Ключ и город -
  // из замороженного контекста: адрес уже сменился на предложение.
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

// M8 + H11: повтор упавшего запроса предложения при возврате сети - через
// useRevalidator().revalidate() вместо retry из useOfferLoader. Компонент
// живёт в каркасе, выше errorElement дочернего маршрута: он переживает и
// успешную страницу с ошибкой секции, и errorElement основного запроса.
// Реагирует только на переход offline -> online (ref предыдущего статуса),
// только на /offer/* и только когда запрос реально упал; изменение состояния
// revalidator, повторный online и здоровый маршрут не запускают новый цикл.
//
// Если сеть вернулась, пока loader целевого /offer/* ещё ждёт завершения
// остальных запросов (location ещё старый, например '/'), переход online
// запоминается до исхода перехода: при ошибке маршрута выполняется один
// revalidate, при успехе/отмене/уходе на другой маршрут флаг сбрасывается.
function OfferOnlineRecovery() {
  const isOnline = useOnlineStatus();
  const location = useLocation();
  const navigation = useNavigation();
  const {revalidate} = useRevalidator();
  const offerStatus = useAppSelector(selectOfferStatus);
  const nearbyStatus = useAppSelector(selectNearbyStatus);
  const reviewsStatus = useAppSelector(selectReviewsStatus);

  const isOfferLocation = location.pathname.startsWith('/offer/');
  const navigationTargetPath = navigation.state === 'loading' ? navigation.location.pathname : '';
  const navigationTargetKey = navigation.state === 'loading' ? navigation.location.key : '';
  const isNavigatingToOffer = navigationTargetPath.startsWith('/offer/');
  // 404 основного предложения (offerStatus === 'not-found') - не сбой
  // сети: ошибки nearby/comments того же неизвестного id не должны
  // запускать восстановление по online. Восстановление нужно только для
  // сетевого/серверного сбоя основного запроса или упавшей секции
  // успешно загруженного предложения.
  const hasOfferError =
    offerStatus === 'error' ||
    (offerStatus === 'success' && (nearbyStatus === 'error' || reviewsStatus === 'error'));

  const wasOnlineRef = useRef(isOnline);
  // Ключ целевой записи, за которой сохранено ожидание восстановления.
  // Замена цели (A -> B) сбрасывает ожидание A и не повторяет B без
  // собственного перехода offline -> online.
  const pendingRecoveryKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const wasOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;

    if (!wasOnline && isOnline) {
      if (isNavigatingToOffer) {
        // Целевой маршрут ещё грузится: решение примем по его исходу.
        pendingRecoveryKeyRef.current = navigationTargetKey;
        return;
      }

      if (isOfferLocation && hasOfferError) {
        pendingRecoveryKeyRef.current = null;
        void revalidate();
      }

      return;
    }

    const pendingKey = pendingRecoveryKeyRef.current;

    if (pendingKey === null) {
      return;
    }

    if (isNavigatingToOffer) {
      if (navigationTargetKey !== pendingKey) {
        // Цель перехода заменена (отмена A переходом на B): ожидание A
        // больше не относится к новому маршруту.
        pendingRecoveryKeyRef.current = null;
      }

      return;
    }

    if (location.key === pendingKey && isOfferLocation && hasOfferError && isOnline) {
      pendingRecoveryKeyRef.current = null;
      void revalidate();
      return;
    }

    // Переход завершился успехом, отменой или уходом с предложения:
    // ожидание восстановления больше не нужно.
    pendingRecoveryKeyRef.current = null;
  }, [
    isOnline,
    isOfferLocation,
    location.key,
    isNavigatingToOffer,
    navigationTargetKey,
    hasOfferError,
    revalidate,
  ]);

  return null;
}

function AppLayoutContent({mainSlot}: {mainSlot?: ReactNode}) {
  const dispatch = useAppDispatch();
  const authInfo = useAppSelector(selectAuthInfo);
  const verifiedToken = useAppSelector(selectVerifiedToken);
  const isAuthorized = authInfo !== null;
  const favoriteIds = useAppSelector(selectFavoriteIds);

  // Счётчик шапки - подтверждённое число из Redux (H9/M5): useOptimistic
  // отвечает только за иконку кнопки, счётчик обновляется после POST.
  const favoritesCount = useOptimisticFavoritesCount(favoriteIds);

  // H11: статус сети через useSyncExternalStore - плашка «Нет соединения»
  // над шапкой и сигнал автоповтора для useOfferLoader.
  const isOnline = useOnlineStatus();

  const location = useLocation();
  const navigationType = useNavigationType();
  const displayed = useAnimatedOutlet();
  const isMainDisplayed = displayed.pathname === MAIN_PATH;

  // Замороженный контекст маршрутизатора главной (M6) - состояние, а не
  // ref: значение читается в рендере (провайдер слота). Обновляется
  // рендер-фазой (паттерн «adjusting state during render») на каждом
  // коммите с адресом главной; после ухода замирает на её последнем
  // состоянии. Гейт - ЖИВОЙ адрес: коммит роутера на предложение приходит
  // раньше переходной смены экрана, и главная не должна увидеть URL
  // предложения даже на один кадр - иначе sort/q сбросятся, а порции H7
  // потеряются.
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

  // Сеансу можно верить, когда проверка ЗАВЕРШЕНА и подтверждён именно
  // ТЕКУЩИЙ токен (проверка при старте, вход или выход). Пока токен
  // другой или его никто не проверял - маршруты ждут: приватный экран
  // не должен успеть отправить вошедшего на /login до ответа сервера.
  // Подписка на isChecking - не только семантика, но и реактивность:
  // 401 на чужом токене не меняет ни один токен-селектор (null -> null),
  // и без неё завершение проверки не перерисовало бы каркас.
  const isCheckingAuth = useAppSelector(selectIsCheckingAuth);
  const isSessionKnown = !isCheckingAuth && verifiedToken === readToken();

  // Слот главной под замороженным контекстом (M6): null-слот допустим для
  // тестов каркаса, приложение всегда передаёт MainRoute. Алиас импорта
  // снимает требования camelcase/PascalCase с внутреннего имени React
  // Router - сам API остаётся официальным экспортом библиотеки.
  const mainElement =
    mainSlot === undefined ? null : (
      <RouterLocationContext.Provider value={mainRouterContext}>
        {mainSlot}
      </RouterLocationContext.Provider>
    );

  return (
    <>
      <OfferOnlineRecovery />
      <Icons />
      <div className="page">
        {/* H11: доступная плашка статуса сети над шапкой. */}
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
        {/* Один стабильный ребёнок (M3): вход/выход классов достаются
            узлам, которые появились и исчезли внутри него, - смена
            экрана анимируется прежними типами offer-forward / offer-back,
            а правки query остаются 'none' без анимации. */}
        <ViewTransition
          name="route"
          enter={ROUTE_ENTER_CLASSES}
          exit={ROUTE_EXIT_CLASSES}
          update={NO_TRANSITION_CLASSES}
        >
          <div className="page__routes">
            {isSessionKnown ? (
              <>
                {/* M6: главная не размонтируется - прячется Activity.
                    Состояние, DOM и подписки эффектов переживают уход. */}
                <Activity mode={isMainDisplayed ? 'visible' : 'hidden'}>
                  {mainElement}
                </Activity>
                {/* Остальные экраны - обычным outlet: при переходе дерево
                    сменяется целиком. */}
                {isMainDisplayed ? null : displayed.element}
              </>
            ) : (
              <main className="page__main">
                <div className="container">
                  <title>Six Cities</title>
                  <PageLoader text="Checking your session…" />
                </div>
              </main>
            )}
          </div>
        </ViewTransition>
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
  // Провайдер здесь же: сам каркас (шапка, счётчик избранного, статусы
  // сеанса) тоже читает Redux, а не только дочерние маршруты. Внутри -
  // общий оптимистичный слой H9: карточки, страница предложения и
  // счётчик шапки делят одну очередь. store приходит из getAppRoutes -
  // тот же экземпляр получают loader маршрута предложения (M8) и тесты.
  return (
    <Provider store={store}>
      <OptimisticFavoritesProvider>
        <AppLayoutContent mainSlot={mainSlot} />
      </OptimisticFavoritesProvider>
    </Provider>
  );
}
