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
import {OFFER_RETRY_LIMIT} from '@/shared/config/variant';

// H2. `useOfferLoader(offerId)` - загрузка страницы предложения без гонок:
// предложение, соседи и отзывы - три отдельных thunk-а Redux, которые
// диспетчатся вместе и отменяются вместе.
//
// Гонки решены циклами загрузки: каждый запуск получает монотонный номер,
// и ответ любого прошлого цикла (смена id, автоповтор, повтор руками)
// отбрасывается ещё до записи в состояние. Смена id и размонтирование
// отменяют летящие запросы через promise.abort() у thunk-а - отменённая
// загрузка НЕ ошибка: редьюсер игнорирует её реакцию, экран не показывает
// ни устаревшие данные, ни сообщение о сбое.
//
// Сетевой сбой (ответа не было) повторяется автоматически не больше
// OFFER_RETRY_LIMIT раз (параметр варианта 3) с паузой, затем - только
// вручную кнопкой «Повторить» (retry). 404 переводит хук в not-found -
// страница показывает экран 404. Ответ сервера (не сеть) не повторяется
// автоматически: повтор такого сбоя - дело пользователя.
//
// Пока не хватает сети (H11, этап 9), запланированный автоповтор
// приостанавливается и возобновляется по возвращению сети - за это
// отвечает отдельная подписка в том же хуке.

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

// Пауза между автоматическими повторами: достаточно, чтобы не давить на
// сервер, и достаточно короткая, чтобы человек не успел уйти со страницы.
export const OFFER_RETRY_PAUSE_MS = 1000;

interface InFlightRequests {
  cycle: number;
  offer: {abort: () => void};
  nearby: {abort: () => void};
  reviews: {abort: () => void};
}

export function useOfferLoader(offerId: string): UseOfferLoaderResult {
  const dispatch = useAppDispatch();
  const status = useAppSelector(selectOfferStatus);
  const offer = useAppSelector(selectCurrentOffer);
  const offerError = useAppSelector(selectOfferError);
  const nearby = useAppSelector(selectNearbyOffers);
  const nearbyStatus = useAppSelector(selectNearbyStatus);
  const reviews = useAppSelector(selectReviews);
  const reviewsStatus = useAppSelector(selectReviewsStatus);

  // Номер текущего цикла: ответы прошлых циклов игнорируются целиком.
  const cycleRef = useRef(0);
  const inFlightRef = useRef<InFlightRequests | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const autoRetriesRef = useRef(0);

  // Аккумулятор актуальной runLoad для отложенного автоповтора: таймер
  // срабатывает позже рендера и зовёт версию последнего коммита.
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

  // Один цикл загрузки. `reset` очищает накопленные данные - на смене id
  // и ручном повторе; автоматический повтор внутри того же id данные
  // сохраняет: соседи и отзывы могли уже доехать.
  const runLoad = useCallback(
    (id: string, reset: boolean) => {
      cancelRetryTimer();
      abortInFlight();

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
        // Ответ прошлого цикла: он отменён и уже не интересует.
        if (cycle !== cycleRef.current) {
          return;
        }

        // Отмена - не ошибка: пользователь сменил страницу или id.
        if (action.meta.requestStatus !== 'rejected' || action.meta.aborted || action.meta.condition) {
          return;
        }

        const rejection = action.payload as OfferRejection | undefined;

        // Сетевой сбой - ограниченный автоповтор; всё остальное (404,
        // ответы сервера) ждёт решения пользователя.
        if (rejection?.retriable === true && autoRetriesRef.current < OFFER_RETRY_LIMIT) {
          autoRetriesRef.current += 1;
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            runLoadRef.current(id, false);
          }, OFFER_RETRY_PAUSE_MS);
        }
      });
    },
    [abortInFlight, cancelRetryTimer, dispatch],
  );

  // До отложенного автоповтора доезжает свежая версия загрузки.
  useEffect(() => {
    runLoadRef.current = runLoad;
  }, [runLoad]);

  // Смена id (или первое монтирование): новый цикл с чистого листа.
  // Размонтирование и уход на другой id отменяют летящие запросы и
  // запланированный автоповтор - отменённый запрос не показывает ошибку.
  useEffect(() => {
    runLoad(offerId, true);

    return () => {
      abortInFlight();
      cancelRetryTimer();
    };
  }, [offerId, runLoad, abortInFlight, cancelRetryTimer]);

  // Ручной повтор: счётчик автоповторов обнуляется, загрузка начинается
  // заново - у пользователя снова есть запас автоматических попыток.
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
