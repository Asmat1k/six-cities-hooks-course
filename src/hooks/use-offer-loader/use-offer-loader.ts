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
// Сетевой сбой (ответа не было), таймаут и ответ 5xx повторяются
// автоматически не больше OFFER_RETRY_LIMIT раз (параметр retries = 2) с
// паузой, затем - только вручную кнопкой «Повторить» (retry). Бюджет
// автоповторов принадлежит предложению: смена id начинает его с нуля.
// 404 переводит хук в not-found - страница показывает экран 404. Прочие
// ответы 4xx автоматически не повторяются: повтор - дело пользователя.
//
// H11 (этап 9): пока сети нет, запланированный автоповтор приостанавливается
// (таймер снимается, ожидание сохраняется), а сетевой сбой, случившийся
// уже без сети, не «жжёт» попытки вслепую. Возврат сети возобновляет
// загрузку АКТУАЛЬНОГО id ровно один раз - без второго параллельного
// таймера и без повтора 404, отменённого или уже успешного запроса:
// такие не оставляют ожидания. Статус сети читается useOnlineStatus
// (useSyncExternalStore), а не связкой «эффект + состояние».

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
  const isOnline = useOnlineStatus();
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

  // Бюджет автоповторов принадлежит текущему id (сбрасывается при смене).
  const autoRetriesRef = useRef(0);

  // Ожидание возврата сети: сетевой сбой без сети или автоповтор,
  // замороженный уходом в offline. Только сетевые сбои его ставят.
  const offlinePendingRef = useRef(false);

  // Статус сети для колбэков вне рендера (таймер и ответы thunk-ов).
  const onlineRef = useRef(isOnline);

  // Аккумулятор актуальной runLoad для отложенных запусков: таймер и
  // возврат сети срабатывают позже рендера и зовут версию последнего
  // коммита.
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

        // Оффлайн наступил между планированием и срабатыванием: попытка
        // не «жжётся», а ждёт возврата сети (H11).
        if (!onlineRef.current) {
          offlinePendingRef.current = true;
          return;
        }

        runLoadRef.current(id, false);
      }, OFFER_RETRY_PAUSE_MS);
    },
    [],
  );

  // Один цикл загрузки. `reset` очищает накопленные данные - на смене id
  // и ручном повторе; автоматический повтор внутри того же id данные
  // сохраняет: соседи и отзывы могли уже доехать.
  const runLoad = useCallback(
    (id: string, reset: boolean) => {
      cancelRetryTimer();
      abortInFlight();

      // Новый цикл закрывает ожидание сети прежнего цикла: повтор по
      // «Повторить» и ручные запуски стартуют сами.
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
        // Ответ прошлого цикла: он отменён и уже не интересует.
        if (cycle !== cycleRef.current) {
          return;
        }

        // Отмена - не ошибка: пользователь сменил страницу или id.
        if (action.meta.requestStatus !== 'rejected' || action.meta.aborted || action.meta.condition) {
          return;
        }

        const rejection = action.payload as OfferRejection | undefined;

        if (rejection?.retriable !== true) {
          // 404 и ответы сервера не повторяются автоматически - и не
          // оставляют ожидания сети (H11).
          return;
        }

        // Сетевой сбой. Без сети попытки не «жгутся»: ждём возврата.
        if (!onlineRef.current) {
          offlinePendingRef.current = true;
          return;
        }

        // Ограниченный автоповтор; после исчерпания - только вручную.
        if (autoRetriesRef.current < OFFER_RETRY_LIMIT) {
          scheduleAutoRetry(id);
        }
      });
    },
    [abortInFlight, cancelRetryTimer, dispatch, scheduleAutoRetry],
  );

  // До отложенных запусков доезжает свежая версия загрузки.
  useEffect(() => {
    runLoadRef.current = runLoad;
  }, [runLoad]);

  // Смена id (или первое монтирование): новый цикл с чистого листа и
  // С НОВЫМ бюджетом автоповторов. Размонтирование и уход на другой id
  // отменяют летящие запросы и запланированный автоповтор - отменённый
  // запрос не показывает ошибку.
  useEffect(() => {
    autoRetriesRef.current = 0;
    runLoad(offerId, true);

    return () => {
      abortInFlight();
      cancelRetryTimer();
      offlinePendingRef.current = false;
    };
  }, [offerId, runLoad, abortInFlight, cancelRetryTimer]);

  // Переходы сети (H11). Начальный рендер - не переход и ничего не
  // запускает; смена id тоже: её ожидание сети уже снято новым циклом.
  useEffect(() => {
    const wasOnline = onlineRef.current;

    onlineRef.current = isOnline;

    if (wasOnline === isOnline) {
      return;
    }

    if (!isOnline) {
      // Сеть пропала: запланированный автоповтор замораживается, его
      // попытка не сгорает - дождётся возврата сети.
      if (retryTimerRef.current !== null) {
        cancelRetryTimer();
        offlinePendingRef.current = true;
      }

      return;
    }

    // Сеть вернулась: ровно один запуск актуального предложения, если
    // сетевой сбор его ждал. Второго параллельного таймера нет, запросы
    // отменённых, 404 и успешных циклов ожидания не оставляли.
    if (offlinePendingRef.current) {
      offlinePendingRef.current = false;
      cancelRetryTimer();
      runLoadRef.current(offerId, false);
    }
  }, [isOnline, offerId, cancelRetryTimer]);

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
