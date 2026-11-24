import {RouterProvider, createMemoryRouter} from 'react-router';
import {act, render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {getAppRoutes} from './routes';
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
