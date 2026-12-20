import {useCallback, useEffect, useRef} from 'react';
import {useLocation, useNavigation, useRevalidator} from 'react-router';
import {useAppDispatch, useAppSelector} from '@/app/store/hooks';
import {useOnlineStatus} from '@/shared/lib/use-online-status/use-online-status';
import {
  fetchNearbyOffers,
  fetchReviews,
  selectCurrentOffer,
  selectNearbyStatus,
  selectOfferStatus,
  selectReviewsStatus,
} from '@/entities/offer';

const OFFER_RECOVERY_DELAY_MS = 300;

export function OfferOnlineRecovery() {
  const dispatch = useAppDispatch();
  const isOnline = useOnlineStatus();
  const location = useLocation();
  const navigation = useNavigation();
  const {revalidate, state: revalidationState} = useRevalidator();
  const offerStatus = useAppSelector(selectOfferStatus);
  const nearbyStatus = useAppSelector(selectNearbyStatus);
  const reviewsStatus = useAppSelector(selectReviewsStatus);
  const currentOfferId = useAppSelector((state) => selectCurrentOffer(state)?.id ?? null);

  const isOfferLocation = location.pathname.startsWith('/offer/');
  const navigationTargetPath = navigation.state === 'loading' ? navigation.location.pathname : '';
  const navigationTargetKey = navigation.state === 'loading' ? navigation.location.key : '';
  const isNavigatingToOffer = navigationTargetPath.startsWith('/offer/');
  const hasOfferError =
    offerStatus === 'error' ||
    (offerStatus === 'success' && (nearbyStatus === 'error' || reviewsStatus === 'error'));

  const retryFailedOfferRequests = useCallback(() => {
    if (offerStatus === 'error') {
      void revalidate();
      return;
    }

    if (currentOfferId === null) {
      return;
    }

    if (nearbyStatus === 'error') {
      void dispatch(fetchNearbyOffers({offerId: currentOfferId}));
    }

    if (reviewsStatus === 'error') {
      void dispatch(fetchReviews({offerId: currentOfferId}));
    }
  }, [currentOfferId, dispatch, nearbyStatus, offerStatus, revalidate, reviewsStatus]);

  const wasOnlineRef = useRef(isOnline);
  const pendingRecoveryKeyRef = useRef<string | null>(null);
  const recoveryTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (recoveryTimerRef.current !== null) {
        window.clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    if (recoveryTimerRef.current !== null) {
      window.clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }

    const wasOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;

    if (!wasOnline && isOnline) {
      if (isNavigatingToOffer) {
        pendingRecoveryKeyRef.current = navigationTargetKey;
        return;
      }

      if (isOfferLocation && hasOfferError) {
        pendingRecoveryKeyRef.current = null;

        if (typeof document.startViewTransition === 'function') {
          recoveryTimerRef.current = window.setTimeout(() => {
            recoveryTimerRef.current = null;
            retryFailedOfferRequests();
          }, OFFER_RECOVERY_DELAY_MS);
        } else {
          retryFailedOfferRequests();
        }
      }

      return;
    }

    const pendingKey = pendingRecoveryKeyRef.current;

    if (pendingKey === null) {
      return;
    }

    if (isNavigatingToOffer) {
      if (navigationTargetKey !== pendingKey) {
        pendingRecoveryKeyRef.current = null;
      }

      return;
    }

    if (location.key === pendingKey && isOfferLocation && hasOfferError && isOnline) {
      pendingRecoveryKeyRef.current = null;
      retryFailedOfferRequests();
      return;
    }

    pendingRecoveryKeyRef.current = null;
  }, [
    isOnline,
    isOfferLocation,
    location.key,
    isNavigatingToOffer,
    navigationTargetKey,
    hasOfferError,
    retryFailedOfferRequests,
    revalidationState,
  ]);

  return null;
}
