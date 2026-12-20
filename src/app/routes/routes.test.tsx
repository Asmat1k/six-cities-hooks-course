import {StrictMode} from 'react';
import {RouterProvider, createMemoryRouter} from 'react-router';
import {act, render, screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import {afterEach, beforeEach, describe, expect, it, vi, type MockInstance} from 'vitest';
import {getAppRoutes} from './routes';
import {resetMainHistory} from '@/app/routes/main-history';
import type {Offer, OfferPreview} from '@/entities/offer';
import {appStore, configureAppStore} from '@/app/store';
import {changeCity, DEFAULT_CITY_NAME} from '@/entities/city';
import {
  fetchFavorites,
  fetchOffer,
  fetchOffers,
  postReview,
  resetOfferPage,
  selectCurrentOffer,
  selectReviews,
} from '@/entities/offer';
import {logout} from '@/entities/user';
import {api} from '@/shared/api/api';
import {MOCK_AUTH_INFO} from '@/mocks/auth';
import {getFavoriteOffers, getNearbyOffers, getOfferById, getOffers} from '@/mocks/offers/offers';
import {getReviewsByOfferId} from '@/mocks/reviews';
import {saveToken, TOKEN_STORAGE_KEY} from '@/shared/api/token';

let mock: MockAdapter;

interface RenderRouteResult {
  router: ReturnType<typeof createMemoryRouter>;
}

function renderRoute(path: string): RenderRouteResult {
  const router = createMemoryRouter(getAppRoutes(), {initialEntries: [path]});
  render(<RouterProvider router={router} />);

  return {router};
}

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
  mock.onDelete('/logout').reply(204);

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
    const {router} = renderRoute('/LOGIN');

    expect(await screen.findByRole('heading', {name: /404\s*Not Found/i})).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/LOGIN');
    expect(document.title).toBe('Six Cities - 404');
  });

  it('redirects the guest from /favorites to /login without the protected screen', async () => {
    mock.onGet('/offers').reply(200, getOffers());
    const {router} = renderRoute('/favorites');

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    });

    expect(router.state.location.pathname).toBe('/login');
    expect(await screen.findByRole('heading', {name: 'Sign in'})).toBeInTheDocument();
    expect(screen.queryByText('Saved listing')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
  });

  it('shows the catalog error screen with Try again when the server is down', async () => {
    mock.onGet('/offers').networkError();
    renderRoute('/');

    expect(await screen.findByRole('alert')).toHaveTextContent('Server is unavailable');

    mock.onGet('/offers').reply(200, getOffers());

    await userEvent.click(screen.getByRole('button', {name: 'Try again'}));

    expect(await screen.findByRole('heading', {name: '4 places to stay in Paris'})).toBeInTheDocument();
  });

  it('shows the empty city state instead of the map when Paris has no offers', async () => {
    mock.onGet('/offers').reply(200, getOffers().filter((offer) => offer.city.name !== 'Paris'));
    renderRoute('/');

    expect(await screen.findByRole('heading', {name: 'No places to stay available'})).toBeInTheDocument();
    expect(
      screen.getByText('We could not find any property available at the moment in Paris'),
    ).toBeInTheDocument();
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
    mock.onPost('/favorite/2/0').reply(200, {...favorites[0], isFavorite: false});
    renderRoute('/favorites');

    expect(await screen.findByRole('heading', {level: 1, name: 'Saved listing'})).toBeInTheDocument();
    expect(screen.getByLabelText('В избранном: 2')).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole('button', {name: 'Remove from favorites'})[0]);

    expect(await screen.findByLabelText('В избранном: 1')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.queryByRole('link', {name: 'Wood and stone place'})).not.toBeInTheDocument();

    const favoritePosts = mock.history.post.filter((entry) => entry.url?.includes('/favorite/'));

    expect(favoritePosts).toHaveLength(1);
    expect(favoritePosts[0].url).toContain('/favorite/2/0');
  });

  it('removes the favorite card and lowers the counter immediately while a delayed remove is pending (M5)', async () => {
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

    expect(screen.queryByRole('link', {name: 'Wood and stone place'})).not.toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByLabelText('В избранном: 1')).toBeInTheDocument();

    resolveRemove([200, {...favorites[0], isFavorite: false}]);

    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(1);
    });
    expect(screen.queryByRole('link', {name: 'Wood and stone place'})).not.toBeInTheDocument();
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
    void 0;
  }

  disconnect(): void {
    this.active = false;
  }

  unobserve(): void {
    void 0;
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

function catalogGrid(): HTMLElement {
  const grid = document.querySelector('.places-layout__list .places-grid');

  if (grid === null) {
    throw new Error('catalog grid is not mounted');
  }

  return grid as HTMLElement;
}

function getCatalogArticles(): HTMLElement[] {
  return within(catalogGrid()).getAllByRole('article');
}

function mockDeferredGet(url: string): {settle: (status: number, data: unknown) => void} {
  let settle: (value: [number, unknown]) => void = () => undefined;

  mock.onGet(url).reply(
    () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  );

  return {
    settle: (status, data) => {
      settle([status, data]);
    },
  };
}

function getCount(url: string): number {
  return mock.history.get.filter((entry) => entry.url === url).length;
}

async function sleep(ms: number): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  });
}

describe('routes: H7 portions with M6 Activity and H11 offline', () => {
  let scrollToSpy: MockInstance<typeof window.scrollTo>;

  const PARIS_OFFERS = makeCityOffers('Paris', 32, 'p');
  const AMSTERDAM_OFFERS = makeCityOffers('Amsterdam', 20, 'a');

  beforeEach(async () => {
    resetMainHistory();
    FakeRouteIntersectionObserver.instances = [];
    globalThis.IntersectionObserver =
      FakeRouteIntersectionObserver as unknown as typeof IntersectionObserver;
    scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    Object.defineProperty(window.navigator, 'onLine', {value: true, configurable: true});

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

    expect(getCatalogArticles()).toHaveLength(6);
    const citiesNodeBefore = document.querySelector('.cities');
    const mainNodeBefore = document.querySelector('main.page__main');

    fireRouteIntersection(lastRouteObserver());
    expect(getCatalogArticles()).toHaveLength(12);
    fireRouteIntersection(lastRouteObserver());
    expect(getCatalogArticles()).toHaveLength(18);

    setWindowScrollY(1500);

    await userEvent.click(screen.getByRole('link', {name: 'Paris offer 1'}));
    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    await flushRouteSwap();

    expect(document.querySelector('.cities')).toBe(citiesNodeBefore);
    expect(document.querySelector('main.page__main')).toBe(mainNodeBefore);
    expect(findHiddenAncestor(citiesNodeBefore)).not.toBeNull();

    const hiddenObserver = lastRouteObserver();
    fireRouteIntersection(hiddenObserver);
    expect(hiddenObserver.isActive()).toBe(false);
    expect(document.querySelectorAll('.places-grid .place-card')).toHaveLength(18);

    await act(async () => {
      await router.navigate(-1);
    });
    await flushRouteSwap();

    expect(await screen.findByRole('heading', {name: '32 places to stay in Paris'})).toBeInTheDocument();
    expect(document.querySelector('.cities')).toBe(citiesNodeBefore);
    expect(getCatalogArticles()).toHaveLength(18);
    expect(scrollToSpy).toHaveBeenCalledWith(0, 1500);

    const resumedObserver = lastRouteObserver();
    expect(resumedObserver.isActive()).toBe(true);
    fireRouteIntersection(resumedObserver);
    expect(getCatalogArticles()).toHaveLength(24);
  });

  it('the city survives hiding; the unapplied search text does not (M6)', async () => {
    mock.onGet('/offers').reply(200, [...PARIS_OFFERS, ...AMSTERDAM_OFFERS]);
    const amsterdamOffer = makeFullOffer(AMSTERDAM_OFFERS[0]);
    mockFullOfferApi(amsterdamOffer);

    const {router} = renderRoute('/');
    await screen.findByRole('heading', {name: '32 places to stay in Paris'});

    await userEvent.click(screen.getByRole('button', {name: 'Amsterdam'}));
    expect(await screen.findByRole('heading', {name: '20 places to stay in Amsterdam'})).toBeInTheDocument();
    fireRouteIntersection(lastRouteObserver());
    expect(getCatalogArticles()).toHaveLength(12);
    setWindowScrollY(900);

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
    expect(getCatalogArticles()).toHaveLength(12);
    expect(screen.getByPlaceholderText('Search by title')).toHaveValue('');
    expect(scrollToSpy).toHaveBeenCalledWith(0, 900);
  });

  it('Back from a changed sort restores the previous listing with its portions and scroll (H7)', async () => {
    mock.onGet('/offers').reply(200, PARIS_OFFERS);
    const parisOffer = makeFullOffer(PARIS_OFFERS[0]);
    mockFullOfferApi(parisOffer);

    const {router} = renderRoute('/');
    await screen.findByRole('heading', {name: '32 places to stay in Paris'});

    fireRouteIntersection(lastRouteObserver());
    fireRouteIntersection(lastRouteObserver());
    expect(getCatalogArticles()).toHaveLength(18);
    setWindowScrollY(1500);

    await userEvent.click(screen.getByRole('button', {name: /Sort by/}));
    await userEvent.click(screen.getByRole('option', {name: 'Price: low to high'}));
    expect(await screen.findByRole('heading', {name: '32 places to stay in Paris'})).toBeInTheDocument();
    expect(getCatalogArticles()).toHaveLength(6);

    await userEvent.click(screen.getByRole('link', {name: 'Paris offer 1'}));
    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();

    await act(async () => {
      await router.navigate(-1);
    });
    await flushRouteSwap();

    expect(await screen.findByRole('heading', {name: '32 places to stay in Paris'})).toBeInTheDocument();
    expect(getCatalogArticles()).toHaveLength(6);
    expect(router.state.location.search).toContain('sort=price-asc');

    await act(async () => {
      await router.navigate(-1);
    });
    await flushRouteSwap();

    expect(await screen.findByRole('heading', {name: '32 places to stay in Paris'})).toBeInTheDocument();
    expect(getCatalogArticles()).toHaveLength(18);
    expect(router.state.location.search).toBe('');
    expect(document.querySelector('#sort-current')).toHaveTextContent('Popular');
    expect(scrollToSpy).toHaveBeenCalledWith(0, 1500);
  });

  it('offline failure of the offer page recovers once the network returns (H11)', async () => {
    setRouteOnline(false);

    const offer = makeFullOffer(PARIS_OFFERS[0]);
    mock.onGet(`/offers/${offer.id}`).networkError();
    mock.onGet(`/offers/${offer.id}/nearby`).reply(200, []);
    mock.onGet(`/comments/${offer.id}`).reply(200, []);

    renderRoute(`/offer/${offer.id}`);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('No connection')).toBeInTheDocument();

    mock.resetHandlers();
    mockFullOfferApi(offer);

    setRouteOnline(true);

    expect(await screen.findByRole('heading', {level: 1, name: offer.title})).toBeInTheDocument();
    expect(screen.queryByText('No connection')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the offline banner at the route level and hides it back online (H11)', async () => {
    mock.onGet('/offers').reply(200, PARIS_OFFERS);
    renderRoute('/');

    await screen.findByRole('heading', {name: '32 places to stay in Paris'});

    expect(screen.queryByText('No connection')).not.toBeInTheDocument();

    setRouteOnline(false);
    expect(screen.getByText('No connection')).toBeInTheDocument();

    setRouteOnline(true);
    expect(screen.queryByText('No connection')).not.toBeInTheDocument();
  });
});

async function openFromGridLike(router: ReturnType<typeof createMemoryRouter>, index: number): Promise<void> {
  await userEvent.click(within(catalogGrid()).getAllByRole('link')[index]);
  await flushRouteSwap();
}

describe('routes: KT-4 H10 recently viewed', () => {
  const RECENT_KEY = 'six-cities-recent';

  beforeEach(() => {
    resetMainHistory();
    Object.defineProperty(window.navigator, 'onLine', {value: true, configurable: true});
    mock.onDelete('/logout').reply(204);
  });

  function mockCatalog(offers: OfferPreview[]): void {
    mock.onGet('/offers').reply(200, offers);

    for (const offer of offers) {
      mockFullOfferApi(makeFullOffer(offer));
    }
  }

  function recentTitles(): string[] {
    const section = screen.getByRole('region', {name: 'Recently viewed'});

    return within(section)
      .getAllByRole('article')
      .map((card) => card.querySelector('.place-card__title')?.textContent.trim() ?? '');
  }

  async function openFromGrid(router: ReturnType<typeof createMemoryRouter>, index: number): Promise<void> {
    await userEvent.click(within(catalogGrid()).getAllByRole('link')[index]);
    await flushRouteSwap();
  }

  it('records shown offers newest-first, unique, capped at four (A..E + B -> B,E,D,C)', async () => {
    const offers = makeCityOffers('Paris', 5, 'rv');
    mockCatalog(offers);
    const {router} = renderRoute('/');

    expect(await screen.findByRole('heading', {name: '5 places to stay in Paris'})).toBeInTheDocument();
    expect(screen.queryByText('Recently viewed')).not.toBeInTheDocument();

    for (const offerIndex of [0, 1, 2, 3, 4, 1]) {
      await openFromGrid(router, offerIndex);
      expect(
        await screen.findByRole('heading', {level: 1, name: `Paris offer ${String(offerIndex + 1)}`}),
      ).toBeInTheDocument();
      await act(async () => {
        await router.navigate(-1);
      });
      await flushRouteSwap();
    }

    expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual([
      'rv2',
      'rv5',
      'rv4',
      'rv3',
    ]);

    const grid = catalogGrid();
    const section = screen.getByRole('region', {name: 'Recently viewed'});

    expect(grid.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(recentTitles()).toEqual([
      'Paris offer 2',
      'Paris offer 5',
      'Paris offer 4',
      'Paris offer 3',
    ]);
    expect(within(section).getByRole('link', {name: 'Paris offer 2'})).toHaveAttribute('href', '/offer/rv2');
    expect(getCatalogArticles()).toHaveLength(5);
  });

  it('signed-in bookmark on a recent card goes through the same H9/M5 queue', async () => {
    const offers = makeCityOffers('Paris', 1, 'rv');
    const preview = offers[0];

    saveToken('mock-token');
    mock.onGet('/login').reply(200, MOCK_AUTH_INFO);
    mock.onGet('/offers').reply(200, offers);
    mock.onGet('/favorite').reply(200, []);
    mockFullOfferApi(makeFullOffer(preview));
    let posted = 0;

    mock.onPost('/favorite/rv1/1').reply(() => {
      posted += 1;

      return [200, {...preview, isFavorite: true}];
    });
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(['rv1']));

    renderRoute('/');

    expect(await screen.findByRole('heading', {name: '1 places to stay in Paris'})).toBeInTheDocument();

    const section = screen.getByRole('region', {name: 'Recently viewed'});

    await userEvent.click(within(section).getByRole('button', {name: 'Add to favorites'}));

    expect(await screen.findByLabelText('В избранном: 1')).toBeInTheDocument();
    expect(posted).toBe(1);
    await waitFor(() => {
      expect(within(section).getByRole('button', {name: 'Remove from favorites'})).toHaveAttribute('aria-pressed', 'true');
    });
  });

  it('writes history only after a successful show: pending, 404 and cancelled transitions stay out', async () => {
    const offers = makeCityOffers('Paris', 2, 'rv');

    mock.onGet('/offers').reply(200, offers);
    mockFullOfferApi(makeFullOffer(offers[0]));
    const pendingOffer = mockDeferredGet('/offers/rv2');
    const pendingNearby = mockDeferredGet('/offers/rv2/nearby');
    mock.onGet('/comments/rv2').reply(200, []);
    mock.onGet('/offers/ghost404').reply(404, {error: 'not found'});
    mock.onGet('/offers/ghost404/nearby').reply(404, []);
    mock.onGet('/comments/ghost404').reply(404, []);

    const {router} = renderRoute('/');

    expect(await screen.findByRole('heading', {name: '2 places to stay in Paris'})).toBeInTheDocument();

    await openFromGrid(router, 0);
    await act(async () => {
      await router.navigate(-1);
    });
    await flushRouteSwap();
    expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual(['rv1']);

    await openFromGrid(router, 1);
    await act(async () => {
      await router.navigate('/');
    });
    pendingOffer.settle(200, makeFullOffer(offers[1]));
    pendingNearby.settle(200, []);
    await flushRouteSwap();
    expect(screen.getByRole('heading', {name: '2 places to stay in Paris'})).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual(['rv1']);

    await act(async () => {
      await router.navigate('/offer/ghost404');
    });
    expect(await screen.findByRole('heading', {name: /404\s*Not Found/i})).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual(['rv1']);
  });

  it('builds cards from the full catalog: order, unknown ids skipped, city switch keeps them', async () => {
    const paris = makeCityOffers('Paris', 2, 'rv');
    const amsterdam = makeCityOffers('Amsterdam', 2, 'am');

    mock.onGet('/offers').reply(200, [...paris, ...amsterdam]);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(['am2', 'ghost', 'rv1', 'am2']));

    renderRoute('/');

    expect(await screen.findByRole('heading', {name: '2 places to stay in Paris'})).toBeInTheDocument();

    const section = await screen.findByRole('region', {name: 'Recently viewed'});

    expect(within(section).getAllByRole('article')).toHaveLength(2);
    expect(
      within(section)
        .getAllByRole('article')
        .map((card) => card.querySelector('.place-card__title')?.textContent.trim()),
    ).toEqual(['Amsterdam offer 2', 'Paris offer 1']);
    expect(within(section).getByRole('link', {name: 'Amsterdam offer 2'})).toHaveAttribute('href', '/offer/am2');

    await userEvent.click(screen.getByRole('button', {name: 'Amsterdam'}));

    expect(await screen.findByRole('heading', {name: '2 places to stay in Amsterdam'})).toBeInTheDocument();
    expect(recentTitles()).toEqual(['Amsterdam offer 2', 'Paris offer 1']);
  });

  it('bookmark on a recent card follows H9: the guest goes to /login without a request', async () => {
    const offers = makeCityOffers('Paris', 1, 'rv');

    mockCatalog(offers);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(['rv1']));

    const {router} = renderRoute('/');

    expect(await screen.findByRole('heading', {name: '1 places to stay in Paris'})).toBeInTheDocument();

    const section = screen.getByRole('region', {name: 'Recently viewed'});

    await userEvent.click(within(section).getByRole('button', {name: 'Add to favorites'}));
    await flushRouteSwap();

    expect(router.state.location.pathname).toBe('/login');
    expect(mock.history.post).toHaveLength(0);
  });
});

describe('routes: KT-4 M8 loader, cancellation and revalidation', () => {
  beforeEach(() => {
    resetMainHistory();
    Object.defineProperty(window.navigator, 'onLine', {value: true, configurable: true});
    mock.onDelete('/logout').reply(204);
  });

  it('direct /offer/:id shows the hydration fallback and records history after commit', async () => {
    const offers = makeCityOffers('Paris', 1, 'rv');
    const full = makeFullOffer(offers[0]);

    mock.onGet('/offers').reply(200, offers);
    const pendingOffer = mockDeferredGet('/offers/rv1');
    const pendingNearby = mockDeferredGet('/offers/rv1/nearby');
    mock.onGet('/comments/rv1').reply(200, []);

    renderRoute('/offer/rv1');

    expect(await screen.findByText('Loading offer…')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading offer…');
    expect(screen.queryByRole('heading', {level: 1})).not.toBeInTheDocument();
    expect(window.localStorage.getItem('six-cities-recent')).toBeNull();

    pendingOffer.settle(200, full);
    pendingNearby.settle(200, []);

    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('six-cities-recent') ?? '[]')).toEqual(['rv1']);
  });

  it('transition to another offer keeps the old page with a status indicator, then commits', async () => {
    const offers = makeCityOffers('Paris', 2, 'rv');

    mock.onGet('/offers').reply(200, offers);
    mockFullOfferApi(makeFullOffer(offers[0]));
    const pendingOffer = mockDeferredGet('/offers/rv2');
    const pendingNearby = mockDeferredGet('/offers/rv2/nearby');
    mock.onGet('/comments/rv2').reply(200, []);

    const {router} = renderRoute('/offer/rv1');

    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();

    await act(async () => {
      void router.navigate('/offer/rv2');
      await sleep(0);
    });

    expect(screen.getByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading offer…');

    pendingOffer.settle(200, makeFullOffer(offers[1]));
    pendingNearby.settle(200, []);

    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 2'})).toBeInTheDocument();
  });

  it('offer-slice keeps the newest request: stale A answers and A review do not leak into B', async () => {
    const previews = makeCityOffers('Paris', 2, 'rc');
    const offerA = makeFullOffer(previews[0]);
    const offerB = makeFullOffer(previews[1]);
    const review = getReviewsByOfferId('1')[0];

    let settleStaleA: (value: [number, unknown]) => void = () => undefined;

    mock.onGet('/offers/rc1').reply(
      () =>
        new Promise((resolve) => {
          settleStaleA = resolve;
        }),
    );
    mock.onGet('/offers/rc2').reply(200, offerB);
    const store = configureAppStore();

    const staleA = store.dispatch(fetchOffer({offerId: 'rc1'}));

    await store.dispatch(fetchOffer({offerId: 'rc2'}));

    expect(selectCurrentOffer(store.getState())?.id).toBe('rc2');

    settleStaleA([200, offerA]);
    await staleA;

    expect(selectCurrentOffer(store.getState())?.id).toBe('rc2');

    store.dispatch(postReview.fulfilled({...review, id: 'ra'}, 'req-a', {offerId: 'rc1', comment: 'A', rating: 5}));
    expect(selectReviews(store.getState())).toEqual([]);

    store.dispatch(postReview.fulfilled({...review, id: 'rb'}, 'req-b', {offerId: 'rc2', comment: 'B', rating: 4}));
    expect(selectReviews(store.getState()).map((entry) => entry.id)).toEqual(['rb']);
  });

  it('getAppRoutes(store) loads through the same store the Provider renders', async () => {
    const offers = makeCityOffers('Paris', 1, 'rv');
    const store = configureAppStore();

    mock.onGet('/offers').reply(200, offers);
    mockFullOfferApi(makeFullOffer(offers[0]));

    const router = createMemoryRouter(getAppRoutes(store), {initialEntries: ['/offer/rv1']});

    render(<RouterProvider router={router} />);

    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    expect(selectCurrentOffer(store.getState())?.id).toBe('rv1');
    expect(appStore.getState().offer.offer).toBeNull();
  });

  it.each(['network', '503'])('%s failure shows RequestError; Try again reruns the loader exactly once', async (failure) => {
    const offers = makeCityOffers('Paris', 1, 'rv');
    const full = makeFullOffer(offers[0]);

    mock.onGet('/offers').reply(200, offers);
    if (failure === '503') {
      mock.onGet('/offers/rv1').reply(503);
    } else {
      mock.onGet('/offers/rv1').networkError();
    }
    mock.onGet('/offers/rv1/nearby').networkError();
    mock.onGet('/comments/rv1').networkError();

    renderRoute('/offer/rv1');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(getCount('/offers/rv1')).toBe(1);

    mock.resetHandlers();
    mock.onGet('/offers').reply(200, offers);
    mockFullOfferApi(full);

    await userEvent.click(screen.getByRole('button', {name: 'Try again'}));

    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    await sleep(20);
    expect(getCount('/offers/rv1')).toBe(2);
  });

  it('a failed section keeps the page and other sections; its retry restores it', async () => {
    const offers = makeCityOffers('Paris', 1, 'rv');
    const full = makeFullOffer(offers[0]);
    const nearby = getOffers().filter((offer) => offer.id !== '1');

    mock.onGet('/offers').reply(200, offers);
    mock.onGet('/offers/rv1').reply(200, full);
    mock.onGet('/offers/rv1/nearby').reply(200, nearby);
    mock.onGet('/comments/rv1').networkError();

    renderRoute('/offer/rv1');

    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('link', {name: nearby[0].title})).toBeInTheDocument();

    mock.resetHandlers();
    mock.onGet('/offers').reply(200, offers);
    mock.onGet('/offers/rv1').reply(200, full);
    mock.onGet('/offers/rv1/nearby').reply(200, nearby);
    mock.onGet('/comments/rv1').reply(200, getReviewsByOfferId('1'));

    await userEvent.click(within(screen.getByRole('alert')).getByRole('button', {name: 'Try again'}));

    expect(await screen.findByRole('heading', {name: 'Reviews · 4'})).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('link', {name: nearby[0].title})).toBeInTheDocument();
  });

  it('online returning during the pending target loader retries it exactly once (#36)', async () => {
    const offers = makeCityOffers('Paris', 1, 'rv');
    const full = makeFullOffer(offers[0]);

    mock.onGet('/offers').reply(200, offers);
    setRouteOnline(false);
    mock.onGet('/offers/rv1').networkError();
    const pendingNearby = mockDeferredGet('/offers/rv1/nearby');
    const pendingComments = mockDeferredGet('/comments/rv1');

    const {router} = renderRoute('/');

    expect(await screen.findByRole('heading', {name: '1 places to stay in Paris'})).toBeInTheDocument();

    await openFromGridLike(router, 0);

    setRouteOnline(true);
    await sleep(0);

    mock.resetHandlers();
    mock.onGet('/offers').reply(200, offers);
    mockFullOfferApi(full);
    pendingNearby.settle(200, []);
    pendingComments.settle(200, []);

    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    expect(getCount('/offers/rv1')).toBe(2);

    await sleep(30);
    expect(getCount('/offers/rv1')).toBe(2);

    await act(async () => {
      await router.navigate('/');
    });
    await flushRouteSwap();
    expect(getCount('/offers/rv1')).toBe(2);
  });

  it('leaving before the pending target commits cancels the held recovery (#36)', async () => {
    const offers = makeCityOffers('Paris', 1, 'rv');
    const full = makeFullOffer(offers[0]);

    mock.onGet('/offers').reply(200, offers);
    setRouteOnline(false);
    mock.onGet('/offers/rv1').networkError();
    const pendingNearby = mockDeferredGet('/offers/rv1/nearby');
    const pendingComments = mockDeferredGet('/comments/rv1');

    const {router} = renderRoute('/');

    expect(await screen.findByRole('heading', {name: '1 places to stay in Paris'})).toBeInTheDocument();

    await openFromGridLike(router, 0);
    setRouteOnline(true);
    await sleep(0);

    await act(async () => {
      await router.navigate('/');
    });
    mock.resetHandlers();
    mock.onGet('/offers').reply(200, offers);
    mockFullOfferApi(full);
    pendingNearby.settle(200, []);
    pendingComments.settle(200, []);
    await sleep(30);

    expect(screen.getByRole('heading', {name: '1 places to stay in Paris'})).toBeInTheDocument();
    expect(getCount('/offers/rv1')).toBe(1);
    expect(window.localStorage.getItem('six-cities-recent')).toBeNull();
  });

  it('replacing the pending target A with B drops the held recovery: B fetches once (#44)', async () => {
    const offers = makeCityOffers('Paris', 2, 'rv');
    const fullA = makeFullOffer(offers[0]);
    const fullB = makeFullOffer(offers[1]);

    mock.onGet('/offers').reply(200, offers);
    setRouteOnline(false);
    mock.onGet('/offers/rv1').networkError();
    const pendingNearbyA = mockDeferredGet('/offers/rv1/nearby');
    const pendingCommentsA = mockDeferredGet('/comments/rv1');

    const {router} = renderRoute('/');

    expect(await screen.findByRole('heading', {name: '2 places to stay in Paris'})).toBeInTheDocument();

    await act(async () => {
      void router.navigate('/offer/rv1');
      await sleep(0);
    });
    setRouteOnline(true);
    await sleep(0);

    mock.onGet('/offers/rv2').networkError();
    mock.onGet('/offers/rv2/nearby').networkError();
    mock.onGet('/comments/rv2').networkError();
    await act(async () => {
      void router.navigate('/offer/rv2');
      await sleep(0);
    });

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/offer/rv2');

    await sleep(30);
    expect(getCount('/offers/rv2')).toBe(1);

    pendingNearbyA.settle(200, []);
    pendingCommentsA.settle(200, []);
    mock.resetHandlers();
    mock.onGet('/offers').reply(200, offers);
    mockFullOfferApi(fullA);
    mockFullOfferApi(fullB);
    await sleep(20);
    expect(getCount('/offers/rv2')).toBe(1);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('StrictMode first mount offline recovers with a single revalidate cycle (M8.3)', async () => {
    const offers = makeCityOffers('Paris', 1, 'rv');
    const full = makeFullOffer(offers[0]);

    mock.onGet('/offers').reply(200, offers);
    mock.onGet('/offers/rv1').networkError();
    mock.onGet('/offers/rv1/nearby').networkError();
    mock.onGet('/comments/rv1').networkError();
    setRouteOnline(false);

    const router = createMemoryRouter(getAppRoutes(appStore), {initialEntries: ['/offer/rv1']});

    render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(getCount('/offers/rv1')).toBe(1);

    mock.resetHandlers();
    mock.onGet('/offers').reply(200, offers);
    mockFullOfferApi(full);
    setRouteOnline(true);

    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    await sleep(30);
    expect(getCount('/offers/rv1')).toBe(2);
  });

  it('404 screen and healthy routes stay silent on offline->online cycles (#38)', async () => {
    mock.onGet('/offers/ghost404').reply(404, {error: 'not found'});
    mock.onGet('/offers/ghost404/nearby').reply(404, []);
    mock.onGet('/comments/ghost404').reply(404, []);

    const {router} = renderRoute('/offer/ghost404');

    expect(await screen.findByRole('heading', {name: /404\s*Not Found/i})).toBeInTheDocument();
    expect(getCount('/offers/ghost404')).toBe(1);

    setRouteOnline(false);
    setRouteOnline(true);
    await sleep(20);
    setRouteOnline(true);
    await sleep(20);
    expect(getCount('/offers/ghost404')).toBe(1);

    const offers = makeCityOffers('Paris', 1, 'rv');

    mock.resetHandlers();
    mock.onGet('/offers').reply(200, offers);
    mockFullOfferApi(makeFullOffer(offers[0]));
    await act(async () => {
      await router.navigate('/offer/rv1');
    });
    expect(await screen.findByRole('heading', {level: 1, name: 'Paris offer 1'})).toBeInTheDocument();
    expect(getCount('/offers/rv1')).toBe(1);

    setRouteOnline(false);
    setRouteOnline(true);
    await sleep(20);
    expect(getCount('/offers/rv1')).toBe(1);
  });
});
