import {useCallback, useEffect, useRef} from 'react';
import type {Offer, OfferPreview, Review} from '@/entities/offer';
import {
  fetchNearbyOffers,
  fetchOffer,
  fetchReviews,
  resetOfferPage,
  selectCurrentOffer,
  selectNearbyOffers,
  selectNearbyStatus,
  selectOfferError,
  selectOfferStatus,
  selectReviews,
  selectReviewsStatus,
  type OfferRejection,
} from '@/app/store';
import {useAppDispatch, useAppSelector} from '@/app/store/hooks';
import {useOnlineStatus} from '@/hooks/use-online-status/use-online-status';
import {OFFER_RETRY_LIMIT} from '@/shared/config/variant';

export type OfferLoaderStatus = 'idle' | 'loading' | 'success' | 'error' | 'not-found';

export interface UseOfferLoaderResult {
  status: OfferLoaderStatus;
  offer: Offer | null;
  nearby: OfferPreview[];
  nearbyStatus: 'idle' | 'loading' | 'success' | 'error';
  reviews: Review[];
  reviewsStatus: 'idle' | 'loading' | 'success' | 'error';
  error: string | null;
  retry: () => void;
}

export const OFFER_RETRY_PAUSE_MS = 1000;

interface InFlightRequests {
  cycle: number;
  offer: {abort: () => void};
  nearby: {abort: () => void};
  reviews: {abort: () => void};
}

export function useOfferLoader(offerId: string): UseOfferLoaderResult {
  const dispatch = useAppDispatch();
  const isOnline = useOnlineStatus();
  const status = useAppSelector(selectOfferStatus);
  const offer = useAppSelector(selectCurrentOffer);
  const offerError = useAppSelector(selectOfferError);
  const nearby = useAppSelector(selectNearbyOffers);
  const nearbyStatus = useAppSelector(selectNearbyStatus);
  const reviews = useAppSelector(selectReviews);
  const reviewsStatus = useAppSelector(selectReviewsStatus);

  const cycleRef = useRef(0);
  const inFlightRef = useRef<InFlightRequests | null>(null);
  const retryTimerRef = useRef<number | null>(null);

  const autoRetriesRef = useRef(0);

  const offlinePendingRef = useRef(false);

  const onlineRef = useRef(isOnline);

  const runLoadRef = useRef<(id: string, reset: boolean) => void>(() => undefined);

  const cancelRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const abortInFlight = useCallback(() => {
    const inFlight = inFlightRef.current;

    if (inFlight !== null) {
      inFlight.offer.abort();
      inFlight.nearby.abort();
      inFlight.reviews.abort();
      inFlightRef.current = null;
    }
  }, []);

  const scheduleAutoRetry = useCallback(
    (id: string) => {
      autoRetriesRef.current += 1;
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;

        if (!onlineRef.current) {
          offlinePendingRef.current = true;
          return;
        }

        runLoadRef.current(id, false);
      }, OFFER_RETRY_PAUSE_MS);
    },
    [],
  );

  const runLoad = useCallback(
    (id: string, reset: boolean) => {
      cancelRetryTimer();
      abortInFlight();

      offlinePendingRef.current = false;

      const cycle = ++cycleRef.current;

      if (reset) {
        dispatch(resetOfferPage());
      }

      const offerRequest = dispatch(fetchOffer({offerId: id}));
      const nearbyRequest = dispatch(fetchNearbyOffers({offerId: id}));
      const reviewsRequest = dispatch(fetchReviews({offerId: id}));

      inFlightRef.current = {
        cycle,
        offer: offerRequest,
        nearby: nearbyRequest,
        reviews: reviewsRequest,
      };

      void offerRequest.then((action) => {
        if (cycle !== cycleRef.current) {
          return;
        }

        if (action.meta.requestStatus !== 'rejected' || action.meta.aborted || action.meta.condition) {
          return;
        }

        const rejection = action.payload as OfferRejection | undefined;

        if (rejection?.retriable !== true) {
          return;
        }

        if (!onlineRef.current) {
          offlinePendingRef.current = true;
          return;
        }

        if (autoRetriesRef.current < OFFER_RETRY_LIMIT) {
          scheduleAutoRetry(id);
        }
      });
    },
    [abortInFlight, cancelRetryTimer, dispatch, scheduleAutoRetry],
  );

  useEffect(() => {
    runLoadRef.current = runLoad;
  }, [runLoad]);

  useEffect(() => {
    autoRetriesRef.current = 0;
    runLoad(offerId, true);

    return () => {
      abortInFlight();
      cancelRetryTimer();
      offlinePendingRef.current = false;
    };
  }, [offerId, runLoad, abortInFlight, cancelRetryTimer]);

  useEffect(() => {
    const wasOnline = onlineRef.current;

    onlineRef.current = isOnline;

    if (wasOnline === isOnline) {
      return;
    }

    if (!isOnline) {
      if (retryTimerRef.current !== null) {
        cancelRetryTimer();
        offlinePendingRef.current = true;
      }

      return;
    }

    if (offlinePendingRef.current) {
      offlinePendingRef.current = false;
      cancelRetryTimer();
      runLoadRef.current(offerId, false);
    }
  }, [isOnline, offerId, cancelRetryTimer]);

  const retry = useCallback(() => {
    autoRetriesRef.current = 0;
    runLoad(offerId, true);
  }, [offerId, runLoad]);

  return {
    status,
    offer,
    nearby,
    nearbyStatus,
    reviews,
    reviewsStatus,
    error: offerError,
    retry,
  };
}
