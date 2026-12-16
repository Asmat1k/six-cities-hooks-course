import {describe, expect, it} from 'vitest';
import type {OfferPreview} from '@/entities/offer';
import {fetchOffers} from './catalog-slice';
import {
  favoritesReducer,
  fetchFavorites,
  selectFavoriteIds,
  selectFavoritesList,
  selectFavoritesStatus,
  toggleFavorite,
} from './favorites-slice';
import {createTestStore} from './create-test-store';

// Тесты избранного (этап 8): GET /favorite наполняет список и
// подтверждённое множество id, POST /favorite подтверждает переключение,
// каталог пересобирает множество по своей загрузке (флаги сеанса).
// Подтверждённое состояние - база, поверх которой работает оптимистичный
// слой H9; регрессии отката и быстрых кликов покрыты тестами самого хука.

function makeOffer(id: string, cityName: string, isFavorite = true): OfferPreview {
  return {
    id,
    title: `Offer ${id}`,
    type: 'apartment',
    price: 100,
    previewImage: `/img/offers/${id}.jpg`,
    city: {
      name: cityName,
      location: {latitude: 48.85661, longitude: 2.35222, zoom: 10},
    },
    location: {latitude: 48.85661, longitude: 2.35222, zoom: 12},
    isFavorite,
    isPremium: false,
    rating: 4,
  };
}

describe('favorites reducer', () => {
  it('starts idle with empty data', () => {
    const state = favoritesReducer(undefined, {type: 'favorites/unknown'});

    expect(state.list).toEqual([]);
    expect(state.favoriteIds).toEqual([]);
    expect(state.status).toBe('idle');
  });

  it('loads the list from GET /favorite and reports success', async () => {
    const {store, mock} = createTestStore();
    const favorites = [makeOffer('1', 'Paris'), makeOffer('2', 'Amsterdam')];

    mock.onGet('/favorite').reply(200, favorites);

    await store.dispatch(fetchFavorites(undefined));

    expect(selectFavoritesList(store.getState())).toEqual(favorites);
    expect(selectFavoriteIds(store.getState())).toEqual(['1', '2']);
    expect(selectFavoritesStatus(store.getState())).toBe('success');
  });

  it('reports the error state on 401: the session is not usable', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/favorite').reply(401);

    await store.dispatch(fetchFavorites(undefined));

    expect(selectFavoritesStatus(store.getState())).toBe('error');
    expect(selectFavoritesList(store.getState())).toEqual([]);
  });

  it('rebuilds the confirmed ids from the loaded catalog flags', async () => {
    const {store, mock} = createTestStore();
    const offers = [makeOffer('1', 'Paris', true), makeOffer('2', 'Amsterdam', false)];

    mock.onGet('/offers').reply(200, offers);

    await store.dispatch(fetchOffers(undefined));

    // Гостю сервер отдаёт все флаги ложными; размеченный каталог -
    // источник подтверждённого множества для счётчика в шапке.
    expect(selectFavoriteIds(store.getState())).toEqual(['1']);
  });

  it('confirms adding through POST /favorite/1/1', async () => {
    const {store, mock} = createTestStore();

    mock.onPost('/favorite/7/1').reply(201, {...makeOffer('7', 'Paris', true)});

    await store.dispatch(toggleFavorite({offerId: '7', status: true}));

    expect(selectFavoriteIds(store.getState())).toEqual(['7']);
  });

  it('confirms removing through POST /favorite/1/0 and keeps the order', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/favorite').reply(200, [makeOffer('1', 'Paris'), makeOffer('2', 'Amsterdam')]);
    await store.dispatch(fetchFavorites(undefined));

    mock.onPost('/favorite/1/0').reply(200, makeOffer('1', 'Paris', false));
    await store.dispatch(toggleFavorite({offerId: '1', status: false}));

    expect(selectFavoriteIds(store.getState())).toEqual(['2']);
  });

  it('does not duplicate the id on a repeated add', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/favorite').reply(200, [makeOffer('1', 'Paris')]);
    await store.dispatch(fetchFavorites(undefined));

    mock.onPost('/favorite/1/1').reply(200, makeOffer('1', 'Paris', true));
    await store.dispatch(toggleFavorite({offerId: '1', status: true}));

    expect(selectFavoriteIds(store.getState())).toEqual(['1']);
  });

  // H9 идемпотентность (docs/TASKS.md:262): переключение - это всегда
  // POST /favorite/{id}/{1|0} (docs/PROJECT.md:217). Ответ 409 на добавление
  // уже добавленного и 404 на удаление уже удалённого означают, что желаемое
  // состояние достигнуто - это не ошибка, отката иконки нет. 404 на
  // добавление и 5xx - настоящие ошибки.
  it('confirms an add the server already had: 409 is not an error', async () => {
    const {store, mock} = createTestStore();

    mock.onPost('/favorite/7/1').reply(409);

    const result = await store.dispatch(toggleFavorite({offerId: '7', status: true}));

    expect(result.meta.requestStatus).toBe('fulfilled');
    expect(selectFavoriteIds(store.getState())).toEqual(['7']);
  });

  it('confirms a remove the server already had: 404 is not an error', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/favorite').reply(200, [makeOffer('1', 'Paris'), makeOffer('2', 'Amsterdam')]);
    await store.dispatch(fetchFavorites(undefined));

    mock.onPost('/favorite/1/0').reply(404);

    const result = await store.dispatch(toggleFavorite({offerId: '1', status: false}));

    expect(result.meta.requestStatus).toBe('fulfilled');
    expect(selectFavoriteIds(store.getState())).toEqual(['2']);
  });

  it('treats 404 on add as a real error (offer is missing)', async () => {
    const {store, mock} = createTestStore();

    mock.onPost('/favorite/7/1').reply(404);

    const result = await store.dispatch(toggleFavorite({offerId: '7', status: true}));

    expect(result.meta.requestStatus).toBe('rejected');
    expect(selectFavoriteIds(store.getState())).toEqual([]);
  });

  it('treats 500 on toggle as a real error (no silent confirm)', async () => {
    const {store, mock} = createTestStore();

    mock.onPost('/favorite/7/1').reply(500);

    const result = await store.dispatch(toggleFavorite({offerId: '7', status: true}));

    expect(result.meta.requestStatus).toBe('rejected');
    expect(selectFavoriteIds(store.getState())).toEqual([]);
  });
});
