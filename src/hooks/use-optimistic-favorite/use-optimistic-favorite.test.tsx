import {render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {Outlet, RouterProvider, createMemoryRouter} from 'react-router';
import {Provider} from 'react-redux';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import type {OfferPreview} from '@/entities/offer';
import {
  OptimisticFavoritesProvider,
  useOptimisticFavorite,
  useOptimisticFavoritesCount,
} from './use-optimistic-favorite';
import {login, selectFavoriteIds} from '@/app/store';
import {useAppSelector} from '@/app/store/hooks';
import {createTestStore, type TestStore} from '@/app/store/create-test-store';
import {MOCK_AUTH_INFO} from '@/mocks/auth';

// Тесты H9 (TASKS.md, этап 8): мгновенное переключение иконки и счётчика,
// откат при ошибке с сообщением, быстрые повторные клики при медленном
// сервере (итог совпадает с последним намерением И с сервером - сериализация
// POST по id), редирект гостя на /login без запроса. Сервер подменяется
// axios-mock-adapter. Файл - контракт хука: он не менялся при переводе
// реализации на useOptimistic (M5).

function makeOffer(id: string): OfferPreview {
  return {
    id,
    title: `Offer ${id}`,
    type: 'apartment',
    price: 100,
    previewImage: `/img/offers/${id}.jpg`,
    city: {
      name: 'Paris',
      location: {latitude: 48.85661, longitude: 2.35222, zoom: 10},
    },
    location: {latitude: 48.85661, longitude: 2.35222, zoom: 12},
    isFavorite: true,
    isPremium: false,
    rating: 4,
  };
}

// Отложенный ответ «сервера»: видно мгновенное намерение, пока летит запрос.
function replyWithDelay(
  mock: TestStore['mock'],
  url: string,
  status: number,
  payload: unknown,
  delayMs: number,
): void {
  mock.onPost(url).reply(() => new Promise((resolve) => {
    setTimeout(() => {
      resolve([status, payload]);
    }, delayMs);
  }));
}

// Карточка-проба: то же, что делает настоящая карточка предложения -
// подтверждённый флаг приходит из Redux (срез каталога обновляет
// offer.isFavorite по ответу POST /favorite), оптимистичный - из хука.
function CardProbe() {
  const confirmedIds = useAppSelector(selectFavoriteIds);
  const confirmed = confirmedIds.includes('1');
  const favorite = useOptimisticFavorite('1', confirmed);

  return (
    <button
      type="button"
      data-testid="toggle-1"
      onClick={favorite.toggle}
      aria-pressed={favorite.isFavorite}
    >
      {favorite.isFavorite ? 'active' : 'idle'}
    </button>
  );
}

// Счётчик шапки-проба: подтверждённое множество приходит из Redux.
function CountProbe() {
  const confirmedIds = useAppSelector(selectFavoriteIds);
  const count = useOptimisticFavoritesCount(confirmedIds);

  return <span data-testid="count">{String(count)}</span>;
}

// Проба подтверждённого множества id (источник видимого списка /favorites):
// список строится по нему, поэтому пока POST не подтверждён - пусто (M5).
function ListProbe() {
  const confirmedIds = useAppSelector(selectFavoriteIds);

  return <span data-testid="list">{confirmedIds.join(',') || 'none'}</span>;
}

function LoginProbe() {
  return <p data-testid="login-screen">Sign in page</p>;
}

let testStore: TestStore;
let router: ReturnType<typeof createMemoryRouter>;

function renderProbes(): void {
  const routes = [
    {
      path: '/',
      element: (
        <Provider store={testStore.store}>
          <OptimisticFavoritesProvider>
            <Outlet />
          </OptimisticFavoritesProvider>
        </Provider>
      ),
      children: [
        {
          index: true,
          element: (
            <main>
              <CardProbe />
              <CountProbe />
              <ListProbe />
            </main>
          ),
        },
        {path: 'login', element: <LoginProbe />},
      ],
    },
  ];

  router = createMemoryRouter(routes, {initialEntries: ['/']});
  render(<RouterProvider router={router} />);
}

async function signIn(): Promise<void> {
  // Сессия в Redux - как после настоящего POST /login (провайдер
  // различает гостя и авторизованного по auth.authInfo).
  await testStore.store.dispatch(login({email: 'a@b.c', password: 'x1'})).unwrap();
}

beforeEach(() => {
  testStore = createTestStore();
  testStore.mock.onPost('/login').reply(200, MOCK_AUTH_INFO);
  window.localStorage.clear();
});

afterEach(() => {
  testStore.mock.restore();
  window.localStorage.clear();
});

describe('useOptimisticFavorite', () => {
  it('icon is optimistic while the count stays Redux-confirmed until POST settles (M5)', async () => {
    let resolvePost: (value: [number, unknown]) => void = () => undefined;
    testStore.mock.onPost('/favorite/1/1').reply(
      () => new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );

    renderProbes();
    await signIn();

    const button = screen.getByTestId('toggle-1');
    await userEvent.click(button);

    // Иконка меняется сразу (оптимистично). Счётчик остаётся подтверждённым:
    // POST ещё не закрыт, Redux не тронут (TASKS.md:261,267).
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('count')).toHaveTextContent('0');

    // Подтверждение сервера - только теперь счётчик догоняет Redux.
    resolvePost([201, makeOffer('1')]);
    await waitFor(() => {
      expect(screen.getByTestId('count')).toHaveTextContent('1');
    });
    expect(selectFavoriteIds(testStore.store.getState())).toEqual(['1']);
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  it('rolls back and shows the toast when the server fails', async () => {
    // Отказ приходит не мгновенно: пока запрос летит, видно намерение.
    replyWithDelay(testStore.mock, '/favorite/1/1', 500, {error: 'no'}, 80);

    renderProbes();
    await signIn();

    const button = screen.getByTestId('toggle-1');

    await userEvent.click(button);

    // Иконка оптимистична сразу (TASKS.md:261), а счётчик - только
    // подтверждённый Redux: пока POST в полёте, он не опережает сервер (M5).
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('count')).toHaveTextContent('0');

    // ...после отказа сервера счётчик остаётся подтверждённым, иконка откатилась.
    await waitFor(() => {
      expect(button).toHaveAttribute('aria-pressed', 'false');
    });
    expect(screen.getByTestId('count')).toHaveTextContent('0');
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    // Сообщение закрывается кнопкой.
    await userEvent.click(screen.getByRole('button', {name: 'Close'}));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  // M5 (TASKS.md:261,267): видимый список /favorites строится по подтверждённому
  // множеству Redux (favorites-selectors.ts), а не по намерению. При задержанном
  // POST список не меняется до fulfilled, иконка меняется сразу.
  it('keeps the /favorites list Redux-confirmed while a delayed toggle POST is pending (M5)', async () => {
    let resolvePost: (value: [number, unknown]) => void = () => undefined;
    testStore.mock.onPost('/favorite/1/1').reply(
      () => new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );

    renderProbes();
    await signIn();

    const button = screen.getByTestId('toggle-1');
    await userEvent.click(button);

    // Иконка оптимистична, но подтверждённое множество (источник списка) - пусто.
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('list')).toHaveTextContent('none');

    // Подтверждение - список догоняет Redux.
    resolvePost([201, makeOffer('1')]);
    await waitFor(() => {
      expect(screen.getByTestId('list')).toHaveTextContent('1');
    });
  });

  it('serializes rapid clicks: the final state matches the last intent and the server', async () => {
    // Медленный сервер: первый ответ приходит через 80 мс.
    replyWithDelay(testStore.mock, '/favorite/1/1', 201, makeOffer('1'), 80);
    // Ответ удаления - семантически честный: isFavorite false.
    testStore.mock.onPost('/favorite/1/0').reply(200, {...makeOffer('1'), isFavorite: false});

    renderProbes();
    await signIn();

    const button = screen.getByTestId('toggle-1');

    // Два быстрых клика при летящем первом запросе.
    await userEvent.click(button);
    await userEvent.click(button);

    // Последнее намерение - «убрать из избранного».
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('count')).toHaveTextContent('0');

    const readFavoriteRequests = () =>
      testStore.mock.history.post
        .filter((entry) => entry.url?.includes('/favorite/1/'))
        .map((entry) => entry.url?.slice(entry.url.lastIndexOf('/') + 1));

    // Очередь доработала: сервер увидел ровно два запроса - добавить,
    // затем убрать (сериализация по id), и подтверждение сошлось
    // с последним намерением.
    await waitFor(() => {
      expect(readFavoriteRequests()).toEqual(['1', '0']);
    });

    expect(selectFavoriteIds(testStore.store.getState())).toEqual([]);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('sends the guest to /login without any favorite request', async () => {
    renderProbes();

    await userEvent.click(screen.getByTestId('toggle-1'));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(await screen.findByTestId('login-screen')).toBeInTheDocument();

    // Запроса на изменение избранного не было вовсе.
    expect(testStore.mock.history.post.filter((entry) => entry.url?.includes('/favorite/'))).toHaveLength(0);
  });

  it('removes a confirmed favorite optimistically and confirms it', async () => {
    testStore.mock.onPost('/favorite/1/0').reply(200, {...makeOffer('1'), isFavorite: false});

    renderProbes();
    await signIn();
    // Подтверждённое множество: id 1 уже в избранном (как из GET /favorite).
    testStore.store.dispatch({
      type: 'favorites/toggleFavorite/fulfilled',
      payload: {offerId: '1', isFavorite: true},
    });

    const button = screen.getByTestId('toggle-1');

    await userEvent.click(button);

    expect(button).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => {
      expect(screen.getByTestId('count')).toHaveTextContent('0');
    });
    await waitFor(() => {
      expect(selectFavoriteIds(testStore.store.getState())).toEqual([]);
    });
  });
});
