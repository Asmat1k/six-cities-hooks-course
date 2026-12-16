import {describe, expect, it, vi} from 'vitest';
import type {Offer, OfferPreview, Review} from '@/entities/offer';
import {saveToken} from '@/shared/api/token';
import {
  fetchNearbyOffers,
  fetchOffer,
  fetchReviews,
  offerPageReducer,
  postReview,
  resetOfferPage,
  selectCurrentOffer,
  selectNearbyOffers,
  selectNearbyStatus,
  selectOfferError,
  selectOfferStatus,
  selectReviews,
  selectReviewsStatus,
} from './offer-slice';
import {createTestStore} from './create-test-store';

// Тесты страницы предложения (этап 7, H2): три отдельных запроса, 404 ->
// not-found, сетевой сбой -> error, и главная регрессия - ОТМЕНА НЕ
// ОШИБКА: promise.abort() летящего запроса оставляет состояние без
// сообщения о сбое. Сервер подменяется axios-mock-adapter.

function makeOffer(id: string): Offer {
  return {
    id,
    title: `Offer ${id}`,
    type: 'apartment',
    price: 120,
    city: {
      name: 'Paris',
      location: {latitude: 48.85661, longitude: 2.35222, zoom: 10},
    },
    location: {latitude: 48.85661, longitude: 2.35222, zoom: 12},
    isFavorite: false,
    isPremium: false,
    rating: 4.8,
    description: 'A quiet place.',
    bedrooms: 1,
    goods: ['Wifi'],
    host: {name: 'Max', avatarUrl: '/img/avatars/user-1.svg', isPro: false},
    images: ['/img/offers/6.jpg'],
    maxAdults: 2,
  };
}

function makeReview(id: string): Review {
  return {
    id,
    date: '2026-11-24T12:00:00.000Z',
    user: {name: 'Max', avatarUrl: '/img/avatars/user-1.svg', isPro: false},
    comment: 'A quiet cozy place with everything we needed for the weekend.',
    rating: 5,
  };
}

describe('offer page reducer and thunks', () => {
  it('starts idle with empty data', () => {
    const state = offerPageReducer(undefined, {type: 'offer/unknown'});

    expect(state.offerStatus).toBe('idle');
    expect(state.offer).toBeNull();
    expect(state.nearby).toEqual([]);
    expect(state.reviews).toEqual([]);
  });

  it('loads the offer, neighbors and reviews by separate requests', async () => {
    const {store, mock} = createTestStore();
    const offer = makeOffer('1');
    const nearby: OfferPreview[] = [];
    const reviews = [makeReview('r1'), makeReview('r2')];

    mock.onGet('/offers/1').reply(200, offer);
    mock.onGet('/offers/1/nearby').reply(200, nearby);
    mock.onGet('/comments/1').reply(200, reviews);

    await Promise.all([
      store.dispatch(fetchOffer({offerId: '1'})),
      store.dispatch(fetchNearbyOffers({offerId: '1'})),
      store.dispatch(fetchReviews({offerId: '1'})),
    ]);

    const state = store.getState();

    expect(selectOfferStatus(state)).toBe('success');
    expect(selectCurrentOffer(state)).toEqual(offer);
    expect(selectNearbyOffers(state)).toEqual(nearby);
    expect(selectNearbyStatus(state)).toBe('success');
    expect(selectReviews(state)).toEqual(reviews);
    expect(selectReviewsStatus(state)).toBe('success');
  });

  it('maps 404 to not-found and keeps the message for the 404 screen', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/offers/missing').reply(404);

    await store.dispatch(fetchOffer({offerId: 'missing'}));

    expect(selectOfferStatus(store.getState())).toBe('not-found');
  });

  it('maps a network failure to error, not to not-found', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/offers/1').networkError();

    await store.dispatch(fetchOffer({offerId: '1'}));

    expect(selectOfferStatus(store.getState())).toBe('error');
    expect(selectOfferError(store.getState())).not.toBeNull();
  });

  // H2 (docs/TASKS.md:234): автоповтор идёт при сетевом сбое, таймауте и
  // ответе 5xx - не больше `retries` раз; остальные ответы - не повторять.
  // Классификация "retriable" живёт в payload отказа и читается useOfferLoader.
  it('marks a network failure as retriable', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/offers/1').networkError();

    const result = await store.dispatch(fetchOffer({offerId: '1'}));

    expect((result.payload as {retriable?: boolean}).retriable).toBe(true);
  });

  it('marks 5xx server responses as retriable (H2 - 500/503/504 must auto-retry)', async () => {
    for (const status of [500, 503, 504]) {
      const {store, mock} = createTestStore();

      mock.onGet('/offers/1').reply(status);

      const result = await store.dispatch(fetchOffer({offerId: '1'}));
      const rejection = result.payload as {kind: string; retriable?: boolean};

      // 5xx - это «сервер недоступен» (error), а не «данных нет» (not-found).
      expect(result.meta.requestStatus).toBe('rejected');
      expect(rejection.kind).toBe('error');
      expect(rejection.retriable).toBe(true);
      expect(selectOfferStatus(store.getState())).toBe('error');
    }
  });

  it('marks a request timeout as retriable (H2 - axios timeout has no response)', async () => {
    const {store, mock} = createTestStore();

    // Таймаут axios (REQUEST_TIMEOUT_MS=5000) даёт ошибку без response ->
    // та же ветка isNetworkError, что и обрыв сети -> повторяемый запрос.
    mock.onGet('/offers/1').timeout();

    const result = await store.dispatch(fetchOffer({offerId: '1'}));

    expect((result.payload as {retriable?: boolean}).retriable).toBe(true);
  });

  it('does not mark a non-404 4xx response as retriable', async () => {
    const {store, mock} = createTestStore();

    mock.onGet('/offers/1').reply(403);

    const result = await store.dispatch(fetchOffer({offerId: '1'}));

    expect((result.payload as {retriable?: boolean}).retriable).toBe(false);
  });

  it('ignores an aborted request: cancellation is not an error', async () => {
    const {store, mock} = createTestStore();

    // Объект-держатель: TS не сужает тип свойства после объявления.
    const deferred: {reject: null | ((error: Error) => void)} = {reject: null};
    mock.onGet('/offers/1').reply(() => new Promise((_resolve, reject) => {
      deferred.reject = reject;
    }));

    const request = store.dispatch(fetchOffer({offerId: '1'}));

    await vi.waitFor(() => {
      expect(deferred.reject).not.toBeNull();
    });

    // Смена id: предыдущий запрос отменяется (H2).
    request.abort();
    deferred.reject?.(new Error('canceled'));
    // Отмена видна в метке реакции (тип объединения сужаем вручную:
    // вызов abort не меняет статический тип промиса).
    const action = (await request) as {meta: {aborted?: boolean}};

    expect(action.meta.aborted).toBe(true);
    // Отменённый ответ не перевёл страницу ни в ошибку, ни в успех:
    // она остаётся ждать данные нового цикла.
    expect(['idle', 'loading']).toContain(selectOfferStatus(store.getState()));
    expect(selectOfferError(store.getState())).toBeNull();
  });

  it('resets the page state on id change', () => {
    const stateWithOffer = offerPageReducer(undefined, fetchOffer.fulfilled(makeOffer('1'), '', {offerId: '1'}));
    const state = offerPageReducer(stateWithOffer, resetOfferPage());

    expect(state.offer).toBeNull();
    expect(state.offerStatus).toBe('idle');
    expect(state.nearby).toEqual([]);
    expect(state.reviews).toEqual([]);
  });

  it('prepends a posted review to the list', async () => {
    const {store, mock} = createTestStore();
    const existingReview = makeReview('r1');
    const postedReview = makeReview('r-new');

    store.dispatch(fetchReviews.fulfilled([existingReview], '', {offerId: '1'}));

    mock.onPost('/comments/1').reply(201, postedReview);
    await store.dispatch(
      postReview({
        offerId: '1',
        comment: postedReview.comment,
        rating: postedReview.rating,
      }),
    );

    const reviews = selectReviews(store.getState());

    expect(reviews).toHaveLength(2);
    expect(reviews[0].id).toBe('r-new');
    expect(mock.history.post[0].headers?.['X-Token']).toBeUndefined();
  });

  it('sends the token with a posted review for the signed-in session', async () => {
    const {store, mock} = createTestStore();
    const postedReview = makeReview('r-new');

    saveToken('token-77');
    mock.onPost('/comments/1').reply(201, postedReview);

    await store.dispatch(postReview({offerId: '1', comment: postedReview.comment, rating: 5}));

    expect(mock.history.post[0].headers?.['X-Token']).toBe('token-77');
    window.localStorage.clear();
  });
});
