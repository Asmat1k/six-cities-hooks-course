import {describe, expect, it, vi} from 'vitest';
import type {OfferPreview} from '@/entities/offer';
import {catalogReducer, fetchOffers, selectCatalogStatus, selectOffers} from './catalog-slice';
import {toggleFavorite} from './favorites-slice';
import {createTestStore} from './create-test-store';

// Тесты среза каталога (этап 7): наполнение списка с сервера через thunk,
// статусы загрузки/ошибки для спиннера и экрана сбоя, синхронизация флага
// избранного с подтверждённым ответом POST /favorite. Сервер подменяется
// axios-mock-adapter (ТЗ этапа 7).

function makeOffer(id: string, cityName: string, isFavorite = false): OfferPreview {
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

const offers: OfferPreview[] = [makeOffer('1', 'Paris'), makeOffer('2', 'Amsterdam')];

describe('catalog reducer', () => {
  it('starts idle with an empty offer list', () => {
    const state = catalogReducer(undefined, {type: 'catalog/unknown'});

    expect(state.offers).toEqual([]);
    expect(state.status).toBe('idle');
  });

  it('fills the list from GET /offers and reports success', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/offers').reply(200, offers);

    await store.dispatch(fetchOffers(undefined));

    expect(selectOffers(store.getState())).toEqual(offers);
    expect(selectCatalogStatus(store.getState())).toBe('success');
  });

  it('shows loading while the request is in flight', async () => {
    const {store, mock} = createTestStore();

    const deferred: {resolve: null | ((response: [number, OfferPreview[]]) => void)} = {
      resolve: null,
    };
    mock.onGet('/offers').reply(() => new Promise((resolve) => {
      deferred.resolve = resolve;
    }));

    const pending = store.dispatch(fetchOffers(undefined));

    // Адаптер получает запрос несколькими микрозадачами позже отправки:
    // ждём, пока «сервер» действительно увидит его.
    await vi.waitFor(() => {
      expect(deferred.resolve).not.toBeNull();
    });

    expect(selectCatalogStatus(store.getState())).toBe('loading');

    deferred.resolve?.([200, offers]);
    await pending;

    expect(selectCatalogStatus(store.getState())).toBe('success');
  });

  it('reports the error state when the server is unreachable', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/offers').networkError();

    await store.dispatch(fetchOffers(undefined));

    expect(selectCatalogStatus(store.getState())).toBe('error');
    expect(selectOffers(store.getState())).toEqual([]);
  });

  it('keeps the old list when a refetch fails', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/offers').reply(200, offers);
    await store.dispatch(fetchOffers(undefined));

    mock.onGet('/offers').networkError();
    await store.dispatch(fetchOffers(undefined));

    // Статус ошибки при живых данных: экран не должен мигать пустотой.
    expect(selectCatalogStatus(store.getState())).toBe('error');
    expect(selectOffers(store.getState())).toEqual(offers);
  });

  it('updates the confirmed favorite flag of the listed offer', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/offers').reply(200, offers);
    await store.dispatch(fetchOffers(undefined));

    // Подтверждение H9: POST /favorite отвечает предложением с флагом -
    // каталог показывает подтверждённое состояние без перезагрузки.
    mock.onPost('/favorite/1/1').reply(200, {...offers[0], isFavorite: true});
    await store.dispatch(toggleFavorite({offerId: '1', status: true}));

    expect(selectOffers(store.getState())[0].isFavorite).toBe(true);
  });
});
