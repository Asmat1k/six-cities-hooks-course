import {RouterProvider, createMemoryRouter} from 'react-router';
import {act, render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {getAppRoutes} from './routes';
import {resetMainHistory} from '@/app/ui/main-history';
import type {Offer, OfferPreview} from '@/entities/offer';
import {
  appStore,
  changeCity,
  DEFAULT_CITY_NAME,
  fetchFavorites,
  fetchOffers,
  logout,
  resetOfferPage,
} from '@/app/store';
import {api} from '@/shared/api/api';
import {MOCK_AUTH_INFO} from '@/mocks/auth';
import {getFavoriteOffers, getNearbyOffers, getOfferById, getOffers} from '@/mocks/offers';
import {getReviewsByOfferId} from '@/mocks/reviews';
import {saveToken, TOKEN_STORAGE_KEY} from '@/shared/api/token';

// Тесты маршрутов на рабочей таблице из routes.tsx (этапы 3-7): настоящий
// каркас, настоящие guard-ы и настоящее хранилище; сервер подменяется
// axios-mock-adapter на том же экземпляре axios, которым пользуется
// приложение. Данные ответов - тестовые моки из src/mocks (ТЗ: моки
// сохраняются для тестов). Асинхронность честная: главная ждёт GET /offers,
// страница предложения - трёх запросов H2, избранное - GET /favorite.
//
// Режимы:
//   - гость (по умолчанию): `/`, `/login`, `/offer/:id`, 404,
//     `/favorites` -> редирект на `/login` без рендера защищённого экрана;
//   - авторизованный (токен + GET /login 200): `/favorites` открыт,
//     `/login` -> редирект на `/`, форма отзыва на странице предложения.
//
// Хранилище - синглтон, состояние течёт между тестами файла: каждый тест
// начинает со сброса города, сеанса и страницы предложения.

let mock: MockAdapter;

interface RenderRouteResult {
  router: ReturnType<typeof createMemoryRouter>;
}

function renderRoute(path: string): RenderRouteResult {
  const router = createMemoryRouter(getAppRoutes(), {initialEntries: [path]});
  render(<RouterProvider router={router} />);

  return {router};
}

// Стандартные ответы «сервера» на все запросы страницы предложения.
function mockOfferApi(offerId: string): void {
  const offer = getOfferById(offerId);

  if (offer !== undefined) {
    mock.onGet(`/offers/${offerId}`).reply(200, offer);
    mock.onGet(`/offers/${offerId}/nearby`).reply(200, getNearbyOffers(offerId));
    mock.onGet(`/comments/${offerId}`).reply(200, getReviewsByOfferId(offerId));
  }
}

beforeEach(async () => {
  mock = new MockAdapter(api);
  window.localStorage.clear();
  // Выход из возможного прошлого сеанса: ждём его окончания, чтобы
  // удаление токена не прилетело посреди следующего сценария.
  mock.onDelete('/logout').reply(204);

  // Синглтон между тестами: начинаем каждый сценарий с чистого города,
  // гостя, пустого каталога и пустой страницы предложения.
  await appStore.dispatch(logout(undefined));
  appStore.dispatch(changeCity(DEFAULT_CITY_NAME));
  appStore.dispatch(resetOfferPage());
  appStore.dispatch(fetchOffers.fulfilled([], '', undefined));
  appStore.dispatch(fetchFavorites.fulfilled([], '', undefined));
});

afterEach(() => {
  mock.restore();
  window.localStorage.clear();
});

describe('routes: guest mode', () => {
  it('renders the main page with Paris by default (ТЗ, раздел 3.1)', async () => {
    mock.onGet('/offers').reply(200, getOffers());
    renderRoute('/');

    expect(await screen.findByRole('heading', {name: '4 places to stay in Paris'})).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(4);
    expect(document.title).toBe('Six Cities - Paris');
    expect(screen.getByText('Paris', {selector: '.cities__link--active'})).toBeInTheDocument();
  });

  it('switches the city through Redux: Amsterdam shows its own four offers', async () => {
    mock.onGet('/offers').reply(200, getOffers());
    renderRoute('/');

    await screen.findByRole('heading', {name: '4 places to stay in Paris'});

    await userEvent.click(screen.getByRole('button', {name: 'Amsterdam'}));

    expect(
      await screen.findByRole('heading', {name: '4 places to stay in Amsterdam'}),
    ).toBeInTheDocument();
    expect(screen.getByText('Amsterdam', {selector: '.cities__link--active'})).toBeInTheDocument();
    expect(document.title).toBe('Six Cities - Amsterdam');
    expect(
      screen.getByRole('link', {name: 'Beautiful & luxurious apartment at great location'}),
    ).toBeInTheDocument();
  });

  it('checks the session at start without a request when there is no token', async () => {
    mock.onGet('/offers').reply(200, getOffers());
    renderRoute('/');

    await screen.findByRole('heading', {name: '4 places to stay in Paris'});

    expect(mock.history.get.some((entry) => entry.url?.includes('/login'))).toBe(false);
  });

  it('renders the login page for the guest', async () => {
    mock.onGet('/offers').reply(200, getOffers());
    renderRoute('/login');

    expect(await screen.findByRole('heading', {name: 'Sign in'})).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument();
    expect(document.title).toBe('Six Cities - Login');
  });

  it('renders the offer page by id through three server requests', async () => {
    mockOfferApi('1');
    renderRoute('/offer/1');

    expect(
      await screen.findByRole('heading', {level: 1, name: 'Beautiful & luxurious apartment at great location'}),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', {name: 'Reviews · 4'})).toBeInTheDocument();
    expect(document.title).toBe('Six Cities - Beautiful & luxurious apartment at great location');
  });

  it('shows three nearby offer cards that link to their offers', async () => {
    mockOfferApi('1');
    renderRoute('/offer/1');

    await screen.findByRole('heading', {level: 1, name: 'Beautiful & luxurious apartment at great location'});

    const nearbyOffers = [
      {id: '2', title: 'Wood and stone place'},
      {id: '3', title: 'Canal View Prinsengracht'},
      {id: '4', title: 'Nice, cozy, warm big bed apartment'},
    ];

    for (const nearbyOffer of nearbyOffers) {
      expect(screen.getByRole('link', {name: nearbyOffer.title})).toHaveAttribute(
        'href',
        `/offer/${nearbyOffer.id}`,
      );
    }
  });

  it('keeps the URL and renders 404 for an unknown offer id', async () => {
    mock.onGet('/offers/missing').reply(404);
    mock.onGet('/offers/missing/nearby').reply(404);
    mock.onGet('/comments/missing').reply(404);
    const {router} = renderRoute('/offer/missing');

    expect(await screen.findByRole('heading', {name: /404\s*Not Found/i})).toBeInTheDocument();
    expect(screen.getByRole('link', {name: 'Back to main page'})).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/offer/missing');
    expect(document.title).toBe('Six Cities - 404');
  });

  it('renders 404 for an unknown path', async () => {
    const {router} = renderRoute('/missing/path');

    expect(await screen.findByRole('heading', {name: /404\s*Not Found/i})).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/missing/path');
  });

  it('renders 404 for a case-mismatched address like /LOGIN', async () => {
    // Маршруты объявлены caseSensitive: набранный с другим регистром адрес
    // не совпадает с `/login` и, как прочие неизвестные, попадает на 404.
    const {router} = renderRoute('/LOGIN');

    expect(await screen.findByRole('heading', {name: /404\s*Not Found/i})).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/LOGIN');
    expect(document.title).toBe('Six Cities - 404');
  });

  it('redirects the guest from /favorites to /login without the protected screen', async () => {
    mock.onGet('/offers').reply(200, getOffers());
    const {router} = renderRoute('/favorites');

    // Редирект подменяет экран с переходной задержкой в одну задачу
    // (см. useAnimatedOutlet): промываем её перед проверками DOM.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    });

    expect(router.state.location.pathname).toBe('/login');
    expect(await screen.findByRole('heading', {name: 'Sign in'})).toBeInTheDocument();
    // Защищённый экран не появился ни до, ни после редиректа.
    expect(screen.queryByText('Saved listing')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
  });

  it('shows the catalog error screen with Try again when the server is down', async () => {
    mock.onGet('/offers').networkError();
    renderRoute('/');

    expect(await screen.findByRole('alert')).toHaveTextContent('Server is unavailable');

    // Сеть ожила: повтор загружает каталог.
    mock.onGet('/offers').reply(200, getOffers());

    await userEvent.click(screen.getByRole('button', {name: 'Try again'}));

    expect(await screen.findByRole('heading', {name: '4 places to stay in Paris'})).toBeInTheDocument();
  });

  it('shows the empty city state instead of the map when Paris has no offers', async () => {
    // Сервер отвечает без парижских предложений (этап 8, main-empty).
    mock.onGet('/offers').reply(200, getOffers().filter((offer) => offer.city.name !== 'Paris'));
    renderRoute('/');

    expect(await screen.findByRole('heading', {name: 'No places to stay available'})).toBeInTheDocument();
    expect(
      screen.getByText('We could not find any property available at the moment in Paris'),
    ).toBeInTheDocument();
    // Вместо карты - статичная заглушка из вёрстки.
    expect(document.querySelector('.map-placeholder')).toBeInTheDocument();
    expect(document.querySelector('.map')).not.toBeInTheDocument();
  });
});

describe('routes: signed-in mode (token + GET /login 200)', () => {
  beforeEach(() => {
    saveToken('mock-token');
    mock.onGet('/login').reply(200, MOCK_AUTH_INFO);
    mock.onGet('/offers').reply(200, getOffers());
  });

  it('renders /favorites with the server list grouped by cities', async () => {
    mock.onGet('/favorite').reply(200, getFavoriteOffers());
    renderRoute('/favorites');

    expect(await screen.findByRole('heading', {level: 1, name: 'Saved listing'})).toBeInTheDocument();
    expect(screen.getByRole('heading', {level: 2, name: 'Amsterdam'})).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(document.title).toBe('Six Cities - Favorites (2)');
    expect(screen.getByText('oliver.conner@gmail.com')).toBeInTheDocument();
  });

  it('redirects the signed-in user from /login to the main page', async () => {
    const {router} = renderRoute('/login');

    // Экран после редиректа рисуется задачей анимации.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    });

    expect(router.state.location.pathname).toBe('/');
    expect(await screen.findByRole('heading', {name: '4 places to stay in Paris'})).toBeInTheDocument();
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument();
  });

  it('hides the review sign-in invite and shows the form for the signed-in user', async () => {
    mockOfferApi('1');
    renderRoute('/offer/1');

    await screen.findByRole('heading', {level: 1, name: 'Beautiful & luxurious apartment at great location'});

    expect(screen.queryByText('to leave a review')).not.toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Submit'})).toBeInTheDocument();
  });

  it('restores the session from the token at start (X-Token header sent)', async () => {
    renderRoute('/');

    await screen.findByRole('heading', {name: '4 places to stay in Paris'});

    expect(screen.getByText('oliver.conner@gmail.com')).toBeInTheDocument();
    const loginRequest = mock.history.get.find((entry) => entry.url?.includes('/login'));

    expect(loginRequest?.headers?.['X-Token']).toBe('mock-token');
  });

  it('signs out: the header loses the email and /favorites closes', async () => {
    mock.onGet('/favorite').reply(200, getFavoriteOffers());
    renderRoute('/favorites');

    await screen.findByRole('heading', {level: 1, name: 'Saved listing'});
    mock.onDelete('/logout').reply(204);

    await userEvent.click(screen.getByRole('button', {name: 'Sign out'}));

    await waitFor(() => {
      expect(screen.getByRole('link', {name: /Sign in/})).toBeInTheDocument();
    });
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('toggles favorites from the page: counter moves at once, the card disappears', async () => {
    const favorites = getFavoriteOffers();

    mock.onGet('/favorite').reply(200, favorites);
    // Ответ удаления - семантически честный: isFavorite false.
    mock.onPost('/favorite/2/0').reply(200, {...favorites[0], isFavorite: false});
    renderRoute('/favorites');

    expect(await screen.findByRole('heading', {level: 1, name: 'Saved listing'})).toBeInTheDocument();
    expect(screen.getByLabelText('В избранном: 2')).toBeInTheDocument();

    // Убираем первое избранное (карточка «Wood and stone place», id 2).
    await userEvent.click(screen.getAllByRole('button', {name: 'Remove from favorites'})[0]);

    // Счётчик в шапке изменился мгновенно, карточка исчезла.
    expect(await screen.findByLabelText('В избранном: 1')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.queryByRole('link', {name: 'Wood and stone place'})).not.toBeInTheDocument();

    // Сервер получил ровно один запрос удаления.
    const favoritePosts = mock.history.post.filter((entry) => entry.url?.includes('/favorite/'));

    expect(favoritePosts).toHaveLength(1);
    expect(favoritePosts[0].url).toContain('/favorite/2/0');
  });

  // M5 (docs/TASKS.md:261,267): видимый список /favorites строится по
  // подтверждённому множеству Redux (selectVisibleFavoriteOffers), а не по
  // намерению. На задержанном удалении это и отличает новую семантику от
  // прежнего «карточка исчезает до ответа»: иконка гаснет сразу, карточка -
  // только после fulfilled.
  it('keeps the favorite card in the visible list until a delayed remove confirms (M5)', async () => {
    const favorites = getFavoriteOffers();

    mock.onGet('/favorite').reply(200, favorites);

    let resolveRemove: (value: [number, unknown]) => void = () => undefined;
    mock.onPost('/favorite/2/0').reply(
      () => new Promise((resolve) => {
        resolveRemove = resolve;
      }),
    );

    renderRoute('/favorites');

    expect(await screen.findByRole('heading', {level: 1, name: 'Saved listing'})).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);

    await userEvent.click(screen.getAllByRole('button', {name: 'Remove from favorites'})[0]);

    // Иконка (намерение) уже погасла, а карточка и счётчик - ещё подтверждённые.
    expect(screen.getByRole('button', {name: 'Add to favorites'})).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('link', {name: 'Wood and stone place'})).toBeInTheDocument();
    expect(screen.getByLabelText('В избранном: 2')).toBeInTheDocument();

    // Подтверждение сервера - карточка уходит из списка, счётчик догоняет.
    resolveRemove([200, {...favorites[0], isFavorite: false}]);

    await waitFor(() => {
      expect(screen.queryByRole('link', {name: 'Wood and stone place'})).not.toBeInTheDocument();
    });
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByLabelText('В избранном: 1')).toBeInTheDocument();
  });

  it('shows Nothing yet saved for the empty favorites list', async () => {
    mock.onGet('/favorite').reply(200, []);
    renderRoute('/favorites');

    expect(await screen.findByRole('heading', {name: 'Nothing yet saved'})).toBeInTheDocument();
    expect(screen.getByRole('link', {name: 'Find a place'})).toHaveAttribute('href', '/');
    expect(document.title).toBe('Six Cities - Favorites (0)');
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });
});

describe('routes: stale token (GET /login 401)', () => {
  it('treats the expired session as a guest and drops the token', async () => {
    saveToken('token-stale');
    mock.onGet('/login').reply(401);
    mock.onGet('/offers').reply(200, getOffers());
    const {router} = renderRoute('/favorites');

    // 401 на проверке сеанса: приватный маршрут честно видит гостя и
    // уводит его на /login; токен из хранилища удалён.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    });

    expect(router.state.location.pathname).toBe('/login');
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(await screen.findByRole('heading', {name: 'Sign in'})).toBeInTheDocument();
  });
});

// ---------- Этап 9: порции H7, скрытие M6 и статус сети H11 ----------
//
// Регрессии маршрутов уровня КТ3: подгрузка порциями и возврат «назад»
// с теми же порциями и прокруткой; главная под <Activity> не
// размонтируется, а прячется (эффеты сняты, DOM и состояние живы);
// офлайн-сбой страницы предложения возобновляется возвратом сети.
// jsdom без IntersectionObserver - тест ставит управляемую заглушку и
// срабатывает за браузер; window.scrollY замещается свойством, а прокрутка
// отслеживается шпионом window.scrollTo (setup уже сделал его no-op).

interface FakeRouteObserverInstance {
  callback: IntersectionObserverCallback;
  isActive: () => boolean;
}

class FakeRouteIntersectionObserver {
  static instances: FakeRouteObserverInstance[] = [];

  private active = true;

  constructor(readonly callback: IntersectionObserverCallback) {
    FakeRouteIntersectionObserver.instances.push({
      callback,
      isActive: () => this.active,
    });
  }

  observe(): void {
    // Хук только подключает детектор; записи доставляет тест.
  }

  disconnect(): void {
    this.active = false;
  }

  unobserve(): void {
    // Не используется хуком.
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

function fireRouteIntersection(instance: FakeRouteObserverInstance): void {
  act(() => {
    instance.callback([{isIntersecting: true} as IntersectionObserverEntry], {} as IntersectionObserver);
  });
}

function lastRouteObserver(): FakeRouteObserverInstance {
  const instance = FakeRouteIntersectionObserver.instances.at(-1);

  if (instance === undefined) {
    throw new Error('No IntersectionObserver was created');
  }

  return instance;
}

// Скрытая Activity-главная: React вешает display: none на корневой узел
// скрытого дерева - ищем его снизу вверх от живого узла главной.
function findHiddenAncestor(element: Element | null): Element | null {
  let current = element;

  while (current !== null) {
    if ((current as HTMLElement).style.display === 'none') {
      return current;
    }

    current = current.parentElement;
  }

  return null;
}

function makeCityOffers(cityName: string, count: number, idPrefix: string): OfferPreview[] {
  const city = {
    name: cityName,
    location: {latitude: 48.85, longitude: 2.35, zoom: 12},
  };

  return Array.from({length: count}, (_, index) => ({
    id: `${idPrefix}${String(index + 1)}`,
    title: `${cityName} offer ${String(index + 1)}`,
    type: 'apartment' as const,
    price: 100 + index,
    previewImage: '/img/offers/6.jpg',
    city,
    location: {latitude: 48.85 + index * 0.001, longitude: 2.35, zoom: 12},
    isFavorite: false,
    isPremium: false,
    rating: 4 + (index % 2),
  }));
}

function makeFullOffer(preview: OfferPreview): Offer {
  return {
    ...preview,
    description: 'A quiet place for the regression test.',
    bedrooms: 2,
    goods: ['Wifi'],
    host: {name: 'Max', avatarUrl: '/img/avatars/user-1.svg', isPro: false},
    images: ['/img/offers/6.jpg'],
    maxAdults: 2,
  };
}

// Мок страницы предложения: полный объект + соседи + пустые отзывы.
function mockFullOfferApi(offer: Offer): void {
  mock.onGet(`/offers/${offer.id}`).reply(200, offer);
  mock.onGet(`/offers/${offer.id}/nearby`).reply(200, []);
  mock.onGet(`/comments/${offer.id}`).reply(200, []);
}

function setRouteOnline(nextOnline: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', {
    value: nextOnline,
    configurable: true,
  });

  act(() => {
    window.dispatchEvent(new Event(nextOnline ? 'online' : 'offline'));
  });
}

async function flushRouteSwap(): Promise<void> {
  // Смена отображаемого экрана едет задачей анимации (setTimeout 0):
  // промываем её, как остальные тесты маршрутов.
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  });
}

function setWindowScrollY(value: number): void {
  Object.defineProperty(window, 'scrollY', {value, configurable: true});

  act(() => {
    window.dispatchEvent(new Event('scroll'));
  });
}

describe('routes: H7 portions with M6 Activity and H11 offline', () => {
  let scrollToSpy: ReturnType<typeof vi.spyOn>;

  const PARIS_OFFERS = makeCityOffers('Paris', 32, 'p');
  const AMSTERDAM_OFFERS = makeCityOffers('Amsterdam', 20, 'a');

  beforeEach(async () => {
    // Память записей истории - модульный синглтон: каждый сценарий
    // начинается с чистых снимков (ключи записей у memory-роутера
    // совпадают между тестами: '0', '1', ...).
    resetMainHistory();
    FakeRouteIntersectionObserver.instances = [];
    globalThis.IntersectionObserver =
      FakeRouteIntersectionObserver as unknown as typeof IntersectionObserver;
    scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    Object.defineProperty(window.navigator, 'onLine', {value: true, configurable: true});

    // Гость по умолчанию: возможный прошлый сеанс закрыт.
    mock.onDelete('/logout').reply(204);
    await appStore.dispatch(logout(undefined));
    appStore.dispatch(changeCity(DEFAULT_CITY_NAME));
    appStore.dispatch(resetOfferPage());
    appStore.dispatch(fetchOffers.fulfilled([], '', undefined));
    appStore.dispatch(fetchFavorites.fulfilled([], '', undefined));
  });

  afterEach(() => {
    scrollToSpy.mockRestore();
    (globalThis as {IntersectionObserver?: typeof IntersectionObserver}).IntersectionObserver =
      undefined;
    Object.defineProperty(window, 'scrollY', {value: 0, configurable: true});
    Object.defineProperty(window.navigator, 'onLine', {value: true, configurable: true});
  });

  it('Back returns the same three portions and scroll: the main is hidden, not unmounted (H7 + M6)', async () => {
    mock.onGet('/offers').reply(200, PARIS_OFFERS);
    const parisOffer = makeFullOffer(PARIS_OFFERS[0]);
    mockFullOfferApi(parisOffer);

    const {router} = renderRoute('/');
    expect(await screen.findByRole('heading', {name: '32 places to stay in Paris'})).toBeInTheDocument();

    // Первая порция (pageSize: 6 карточек), детектор в DOM.
    expect(screen.getAllByRole('article')).toHaveLength(6);
    const citiesNodeBefore = document.querySelector('.cities');
    const mainNodeBefore = document.querySelector('main.page__main');

    // Докручиваем до третьей порции: 6 -> 12 -> 18.
    fireRouteIntersection(lastRouteObserver());
    expect(screen.getAllByRole('article')).toHaveLength(12);
    fireRouteIntersection(lastRouteObserver());
    expect(screen.getAllByRole('article')).toHaveLength(18);

    setWindowScrollY(1500);

    // Уход на предложение: главная НЕ размонтируется - прячется.
    await userEvent.click(screen.getByRole('link', {name: 'Paris offer 1'}));
    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    await flushRouteSwap();

    // Тот же самый узел главной в документе, под display: none.
    expect(document.querySelector('.cities')).toBe(citiesNodeBefore);
    expect(document.querySelector('main.page__main')).toBe(mainNodeBefore);
    expect(findHiddenAncestor(citiesNodeBefore)).not.toBeNull();

    // Скрытая главная не подгружает: колбэк, вставший в очередь ДО
    // снятия наблюдателя, игнорируется. Скрытое дерево выпадает из
    // accessibility-дерева - карточки считаются прямо в DOM.
    const hiddenObserver = lastRouteObserver();
    fireRouteIntersection(hiddenObserver);
    expect(hiddenObserver.isActive()).toBe(false);
    expect(document.querySelectorAll('.places-grid .place-card')).toHaveLength(18);

    // «Назад»: город, порции и прокрутка на месте, без отрисовки с нуля.
    await act(async () => {
      await router.navigate(-1);
    });
    await flushRouteSwap();

    expect(await screen.findByRole('heading', {name: '32 places to stay in Paris'})).toBeInTheDocument();
    expect(document.querySelector('.cities')).toBe(citiesNodeBefore);
    expect(screen.getAllByRole('article')).toHaveLength(18);
    expect(scrollToSpy).toHaveBeenCalledWith(0, 1500);

    // Наблюдатель переподписан после возврата: следующая порция доступна.
    const resumedObserver = lastRouteObserver();
    expect(resumedObserver.isActive()).toBe(true);
    fireRouteIntersection(resumedObserver);
    expect(screen.getAllByRole('article')).toHaveLength(24);
  });

  it('the city survives hiding; the unapplied search text does not (M6)', async () => {
    mock.onGet('/offers').reply(200, [...PARIS_OFFERS, ...AMSTERDAM_OFFERS]);
    const amsterdamOffer = makeFullOffer(AMSTERDAM_OFFERS[0]);
    mockFullOfferApi(amsterdamOffer);

    const {router} = renderRoute('/');
    await screen.findByRole('heading', {name: '32 places to stay in Paris'});

    // Смена города и две порции Амстердама.
    await userEvent.click(screen.getByRole('button', {name: 'Amsterdam'}));
    expect(await screen.findByRole('heading', {name: '20 places to stay in Amsterdam'})).toBeInTheDocument();
    fireRouteIntersection(lastRouteObserver());
    expect(screen.getAllByRole('article')).toHaveLength(12);
    setWindowScrollY(900);

    // «Недонабранный» текст: таймер жив, q в URL ещё не писался.
    await userEvent.type(screen.getByPlaceholderText('Search by title'), 'offer 1');

    const citiesNodeBefore = document.querySelector('.cities');

    await userEvent.click(screen.getByRole('link', {name: 'Amsterdam offer 1'}));
    expect(await screen.findByRole('heading', {level: 1, name: 'Amsterdam offer 1'})).toBeInTheDocument();
    await flushRouteSwap();

    expect(findHiddenAncestor(citiesNodeBefore)).not.toBeNull();

    await act(async () => {
      await router.navigate(-1);
    });
    await flushRouteSwap();

    expect(await screen.findByRole('heading', {name: '20 places to stay in Amsterdam'})).toBeInTheDocument();
    expect(document.querySelector('.cities')).toBe(citiesNodeBefore);
    expect(screen.getAllByRole('article')).toHaveLength(12);
    expect(screen.getByPlaceholderText('Search by title')).toHaveValue('');
    expect(scrollToSpy).toHaveBeenCalledWith(0, 900);
  });

  it('Back from a changed sort restores the previous listing with its portions and scroll (H7)', async () => {
    mock.onGet('/offers').reply(200, PARIS_OFFERS);
    const parisOffer = makeFullOffer(PARIS_OFFERS[0]);
    mockFullOfferApi(parisOffer);

    const {router} = renderRoute('/');
    await screen.findByRole('heading', {name: '32 places to stay in Paris'});

    // Три порции и прокрутка записи A ('/').
    fireRouteIntersection(lastRouteObserver());
    fireRouteIntersection(lastRouteObserver());
    expect(screen.getAllByRole('article')).toHaveLength(18);
    setWindowScrollY(1500);

    // Push сортировки: новая запись истории C, список сброшен к первой
    // порции - так и должно быть (сброс при смене сортировки).
    await userEvent.click(screen.getByRole('button', {name: /Sort by/}));
    await userEvent.click(screen.getByRole('option', {name: 'Price: low to high'}));
    expect(await screen.findByRole('heading', {name: '32 places to stay in Paris'})).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(6);

    // Уход на предложение и возврат к записи сортировки: своя выдача.
    await userEvent.click(screen.getByRole('link', {name: 'Paris offer 1'}));
    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();

    await act(async () => {
      await router.navigate(-1);
    });
    await flushRouteSwap();

    expect(await screen.findByRole('heading', {name: '32 places to stay in Paris'})).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(6);
    expect(router.state.location.search).toContain('sort=price-asc');

    // Ещё «назад» - на запись A: снимок восстанавливает три порции
    // и прокрутку, сортировка возвращается к Popular.
    await act(async () => {
      await router.navigate(-1);
    });
    await flushRouteSwap();

    expect(await screen.findByRole('heading', {name: '32 places to stay in Paris'})).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(18);
    expect(router.state.location.search).toBe('');
    expect(document.querySelector('#sort-current')).toHaveTextContent('Popular');
    expect(scrollToSpy).toHaveBeenCalledWith(0, 1500);
  });

  it('offline failure of the offer page recovers once the network returns (H11)', async () => {
    // Офлайн ДО открытия предложения: GET падает сетевой ошибкой.
    setRouteOnline(false);

    const offer = makeFullOffer(PARIS_OFFERS[0]);
    mock.onGet(`/offers/${offer.id}`).networkError();
    mock.onGet(`/offers/${offer.id}/nearby`).reply(200, []);
    mock.onGet(`/comments/${offer.id}`).reply(200, []);

    renderRoute(`/offer/${offer.id}`);

    // Экран ошибки и доступная плашка над шапкой; автоповторы
    // не «жгутся» без сети.
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Нет соединения')).toBeInTheDocument();

    // Сеть ожила: ровно один повторный цикл без ручного «Повторить».
    mock.resetHandlers();
    mockFullOfferApi(offer);

    setRouteOnline(true);

    expect(await screen.findByRole('heading', {level: 1, name: offer.title})).toBeInTheDocument();
    expect(screen.queryByText('Нет соединения')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the offline banner at the route level and hides it back online (H11)', async () => {
    mock.onGet('/offers').reply(200, PARIS_OFFERS);
    renderRoute('/');

    await screen.findByRole('heading', {name: '32 places to stay in Paris'});

    expect(screen.queryByText('Нет соединения')).not.toBeInTheDocument();

    setRouteOnline(false);
    expect(screen.getByText('Нет соединения')).toBeInTheDocument();

    setRouteOnline(true);
    expect(screen.queryByText('Нет соединения')).not.toBeInTheDocument();
  });
});
