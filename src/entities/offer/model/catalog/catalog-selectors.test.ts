import {describe, expect, it} from 'vitest';
import type {OfferPreview} from '../domain';
import {selectOffers} from './catalog-slice';
import {changeCity} from '@/entities/city';
import {fetchOffers} from './fetch-offers';
import {resetOfferPage} from '../offer/offer-slice';
import {selectOffersByCity} from './catalog-selectors';
import {createTestStore, type TestStore} from '@/test/create-test-store';

function makeOffer(id: string, cityName: string): OfferPreview {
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
    isFavorite: false,
    isPremium: false,
    rating: 4,
  };
}

const PARIS_OFFERS = [makeOffer('p1', 'Paris'), makeOffer('p2', 'Paris')];
const ALL_OFFERS = [...PARIS_OFFERS, makeOffer('a1', 'Amsterdam')];

async function loadOffers(testStore: TestStore, offers: OfferPreview[]): Promise<void> {
  testStore.mock.onGet('/offers').reply(200, offers);
  await testStore.store.dispatch(fetchOffers(undefined));
}

describe('selectOffersByCity', () => {
  it('returns only the offers of the requested city', async () => {
    const testStore = createTestStore();
    await loadOffers(testStore, ALL_OFFERS);

    const state = testStore.store.getState();

    expect(selectOffersByCity(state, 'Paris')).toEqual(PARIS_OFFERS);
    expect(selectOffersByCity(state, 'Amsterdam')).toEqual([ALL_OFFERS[2]]);
    expect(selectOffersByCity(state, 'Hamburg')).toEqual([]);
  });

  it('keeps the same reference for the same input between unrelated actions', async () => {
    const testStore = createTestStore();
    await loadOffers(testStore, ALL_OFFERS);

    const before = selectOffersByCity(testStore.store.getState(), 'Paris');

    testStore.store.dispatch(resetOfferPage());
    testStore.store.dispatch(changeCity('Amsterdam'));

    const after = selectOffersByCity(testStore.store.getState(), 'Paris');

    expect(after).toBe(before);
  });

  it('keeps the reference when the catalog refetch answers the same data', async () => {
    const testStore = createTestStore();
    await loadOffers(testStore, ALL_OFFERS);

    const before = selectOffersByCity(testStore.store.getState(), 'Paris');

    await loadOffers(testStore, ALL_OFFERS);

    const after = selectOffersByCity(testStore.store.getState(), 'Paris');

    expect(after).toEqual(before);
  });

  it('recomputes when the offers actually change', async () => {
    const testStore = createTestStore();
    await loadOffers(testStore, ALL_OFFERS);

    const before = selectOffersByCity(testStore.store.getState(), 'Paris');

    await loadOffers(testStore, [makeOffer('a1', 'Amsterdam')]);

    const after = selectOffersByCity(testStore.store.getState(), 'Paris');

    expect(after).toEqual([]);
    expect(after).not.toBe(before);
  });
});

describe('selectOffers', () => {
  it('exposes the whole catalog as is', async () => {
    const testStore = createTestStore();
    await loadOffers(testStore, ALL_OFFERS);

    expect(selectOffers(testStore.store.getState())).toEqual(ALL_OFFERS);
  });
});
