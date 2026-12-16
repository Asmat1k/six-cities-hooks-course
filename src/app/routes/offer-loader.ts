import type {LoaderFunctionArgs} from 'react-router';
import type {Offer, OfferPreview, Review} from '@/entities/offer';
import type {AppStore, OfferRejection, SectionLoadStatus} from '@/app/store';
import {
  fetchNearbyOffers,
  fetchOffer,
  fetchReviews,
  resetOfferPage,
  selectCurrentOffer,
  selectNearbyOffers,
  selectNearbyStatus,
  selectReviews,
  selectReviewsStatus,
} from '@/app/store';
import {API_SERVER_UNAVAILABLE_MESSAGE} from '@/shared/api/api-errors';

// M8 (этап 11): данные страницы предложения через loader React Router 8.
// Loader сам вызывает thunk-и Redux и передаёт им отмену: при уходе с
// маршрута или новом переходе роутер отменяет request.signal, а слушатель
// вызывает promise.abort() у всех трёх thunk-ов (Д20). Отменённая загрузка
// не ошибка и не попадает в состояние (редьюсер игнорирует её реакции).
//
// Ждём все три запроса, чтобы страница получила согласованный снимок
// предложения, соседей и отзывов; ошибка отдельной секции не валит маршрут,
// а остаётся её статусом на странице. 404 основного предложения и сетевой
// сбой превращаются в Response для errorElement маршрута.

export interface OfferLoaderData {
  offerId: string;
  offer: Offer;
  nearby: OfferPreview[];
  nearbyStatus: SectionLoadStatus;
  reviews: Review[];
  reviewsStatus: SectionLoadStatus;
}

export function createOfferLoader(store: AppStore) {
  return async ({params, request}: LoaderFunctionArgs): Promise<OfferLoaderData | null> => {
    const offerId = params.id ?? '';

    const isAborted = () => request.signal.aborted;

    if (isAborted()) {
      return null;
    }

    store.dispatch(resetOfferPage());

    const offerRequest = store.dispatch(fetchOffer({offerId}));
    const nearbyRequest = store.dispatch(fetchNearbyOffers({offerId}));
    const reviewsRequest = store.dispatch(fetchReviews({offerId}));

    const abortRequests = () => {
      offerRequest.abort();
      nearbyRequest.abort();
      reviewsRequest.abort();
    };

    request.signal.addEventListener('abort', abortRequests, {once: true});

    try {
      const [offerResult] = await Promise.all([offerRequest, nearbyRequest, reviewsRequest]);

      if (isAborted()) {
        return null;
      }

      if (fetchOffer.rejected.match(offerResult)) {
        if (offerResult.meta.aborted || offerResult.meta.condition) {
          return null;
        }

        const rejection: OfferRejection | undefined = offerResult.payload;

        if (rejection?.kind === 'not-found') {
          // React Router распознаёт Response как ответ-errorElement маршрута.
          // eslint-disable-next-line @typescript-eslint/only-throw-error
          throw new Response(rejection.message, {status: 404, statusText: 'Not Found'});
        }

        // eslint-disable-next-line @typescript-eslint/only-throw-error
        throw new Response(rejection?.message ?? API_SERVER_UNAVAILABLE_MESSAGE, {
          status: 503,
          statusText: 'Service Unavailable',
        });
      }

      const state = store.getState();
      const offer = selectCurrentOffer(state);

      if (offer === null) {
        return null;
      }

      return {
        offerId,
        offer,
        nearby: selectNearbyOffers(state),
        nearbyStatus: selectNearbyStatus(state),
        reviews: selectReviews(state),
        reviewsStatus: selectReviewsStatus(state),
      };
    } finally {
      request.signal.removeEventListener('abort', abortRequests);
    }
  };
}
