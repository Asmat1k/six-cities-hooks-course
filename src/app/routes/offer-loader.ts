import type {LoaderFunctionArgs} from 'react-router';
import type {Offer, OfferPreview, Review, OfferRejection, SectionLoadStatus} from '@/entities/offer';
import type {AppStore} from '@/app/store';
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
} from '@/entities/offer';
import {API_SERVER_UNAVAILABLE_MESSAGE} from '@/shared/api/api-errors/api-errors';

class RouteResponseError extends Error {
  readonly status: number;
  readonly statusText: string;
  readonly data: unknown;
  readonly internal = false;

  constructor(data: unknown, init: {status: number; statusText: string}) {
    super(typeof data === 'string' ? data : init.statusText);
    this.name = 'RouteResponseError';
    this.status = init.status;
    this.statusText = init.statusText;
    this.data = data;
  }
}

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
          throw new RouteResponseError(rejection.message, {status: 404, statusText: 'Not Found'});
        }

        throw new RouteResponseError(rejection?.message ?? API_SERVER_UNAVAILABLE_MESSAGE, {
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
