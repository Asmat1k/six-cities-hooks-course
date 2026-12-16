import {createAsyncThunk, createSlice, type UnknownAction} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import type {Offer, OfferPreview, Review} from '@/entities/offer';
import {
  extractApiErrorMessage,
  getApiErrorStatus,
  isCanceledError,
  isRetriableOfferError,
} from '@/shared/api/api-errors';
import type {AppStoreState} from './root-state';
import {toggleFavorite} from './favorites-slice';

// Данные страницы предложения (этап 7, H2): само предложение, соседи и
// отзывы - три отдельных запроса к серверу. Отмена (смена id, уход со
// страницы) приходит через AbortController thunk-а: promise.abort()
// зажигает signal, axios отменяет запрос, а редьюсер игнорирует такую
// реакцию - отмена не ошибка.

export type OfferLoadStatus = 'idle' | 'loading' | 'success' | 'error' | 'not-found';
export type SectionLoadStatus = 'idle' | 'loading' | 'success' | 'error';

export interface OfferPageState {
  offerStatus: OfferLoadStatus;
  // ID предложения, чьи запросы сейчас актуальны (M8): общий срез не должен
  // принимать ответы прошлого маршрута после reset/нового pending.
  activeOfferId: string | null;
  offer: Offer | null;
  // Сообщение последнего НЕотменённого сбоя основного запроса - для
  // экрана ошибки с кнопкой «Повторить».
  offerError: string | null;
  nearbyStatus: SectionLoadStatus;
  nearby: OfferPreview[];
  reviewsStatus: SectionLoadStatus;
  reviews: Review[];
}

const initialState: OfferPageState = {
  offerStatus: 'idle',
  activeOfferId: null,
  offer: null,
  offerError: null,
  nearbyStatus: 'idle',
  nearby: [],
  reviewsStatus: 'idle',
  reviews: [],
};

export interface OfferRejection {
  kind: 'error' | 'not-found';
  message: string;
  // Сетевой сбой (ответа не было): такой отказ имеет смысл повторять
  // автоматически (H2); 404 и ответы сервера - не повторяем.
  retriable: boolean;
}

export const OFFER_NOT_FOUND_MESSAGE = 'We could not find this offer.';

// Отменённый thunk: RTK помечает прерывание по-разному в зависимости от
// момента (до старта - condition, во время полёта - сериализованная
// ошибка отмены). Ни один из вариантов не является ошибкой для страницы.
function isAbortedRejection(action: UnknownAction): boolean {
  const rejection = action as {
    meta?: {aborted?: boolean; condition?: boolean};
    error?: {name?: string; message?: string};
  };

  if (rejection.meta?.aborted === true || rejection.meta?.condition === true) {
    return true;
  }

  return (
    rejection.error?.name === 'CanceledError' ||
    rejection.error?.name === 'AbortError' ||
    rejection.error?.message === 'canceled'
  );
}

interface OfferRequestArgs {
  offerId: string;
}

export const fetchOffer = createAsyncThunk<
  Offer,
  OfferRequestArgs,
  {extra: AxiosInstance; state: AppStoreState; rejectValue: OfferRejection}
>('offer/fetchOffer', async ({offerId}, {extra: api, signal, rejectWithValue}) => {
  try {
    const {data} = await api.get<Offer>(`/offers/${offerId}`, {signal});

    return data;
  } catch (error) {
    // Отмена пробрасывается как есть: редьюсер отличит её по метке.
    if (isCanceledError(error)) {
      throw error;
    }

    if (getApiErrorStatus(error) === 404) {
      return rejectWithValue({kind: 'not-found', message: OFFER_NOT_FOUND_MESSAGE, retriable: false});
    }

    return rejectWithValue({
      kind: 'error',
      message: extractApiErrorMessage(error),
      retriable: isRetriableOfferError(error),
    });
  }
});

export const fetchNearbyOffers = createAsyncThunk<
  OfferPreview[],
  OfferRequestArgs,
  {extra: AxiosInstance; state: AppStoreState; rejectValue: OfferRejection}
>('offer/fetchNearbyOffers', async ({offerId}, {extra: api, signal, rejectWithValue}) => {
  try {
    const {data} = await api.get<OfferPreview[]>(`/offers/${offerId}/nearby`, {signal});

    return data;
  } catch (error) {
    if (isCanceledError(error)) {
      throw error;
    }

    return rejectWithValue({
      kind: 'error',
      message: extractApiErrorMessage(error),
      retriable: isRetriableOfferError(error),
    });
  }
});

export const fetchReviews = createAsyncThunk<
  Review[],
  OfferRequestArgs,
  {extra: AxiosInstance; state: AppStoreState; rejectValue: OfferRejection}
>('offer/fetchReviews', async ({offerId}, {extra: api, signal, rejectWithValue}) => {
  try {
    const {data} = await api.get<Review[]>(`/comments/${offerId}`, {signal});

    return data;
  } catch (error) {
    if (isCanceledError(error)) {
      throw error;
    }

    return rejectWithValue({
      kind: 'error',
      message: extractApiErrorMessage(error),
      retriable: isRetriableOfferError(error),
    });
  }
});

export interface PostReviewRequest {
  offerId: string;
  comment: string;
  rating: number;
}

export const postReview = createAsyncThunk<
  Review,
  PostReviewRequest,
  {extra: AxiosInstance; state: AppStoreState; rejectValue: {message: string}}
>('offer/postReview', async ({offerId, comment, rating}, {extra: api, rejectWithValue}) => {
  try {
    const {data} = await api.post<Review>(`/comments/${offerId}`, {comment, rating});

    return data;
  } catch (error) {
    return rejectWithValue({message: extractApiErrorMessage(error)});
  }
});

const offerSlice = createSlice({
  name: 'offer',
  initialState,
  reducers: {
    // Смена id предложения: всё, что относится к старому id, уходит -
    // устаревшие данные не должны показаться ни на миг (H2).
    resetOfferPage(state) {
      state.offerStatus = 'idle';
      state.activeOfferId = null;
      state.offer = null;
      state.offerError = null;
      state.nearbyStatus = 'idle';
      state.nearby = [];
      state.reviewsStatus = 'idle';
      state.reviews = [];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchOffer.pending, (state, action) => {
        state.activeOfferId = action.meta.arg.offerId;
        state.offerStatus = 'loading';
      })
      .addCase(fetchOffer.fulfilled, (state, action) => {
        if (state.activeOfferId !== null && state.activeOfferId !== action.meta.arg.offerId) {
          return;
        }

        state.offer = action.payload;
        state.offerStatus = 'success';
        state.offerError = null;
      })
      .addCase(fetchOffer.rejected, (state, action) => {
        if (isAbortedRejection(action)) {
          return;
        }

        if (state.activeOfferId !== null && state.activeOfferId !== action.meta.arg.offerId) {
          return;
        }

        const rejection = action.payload;

        state.offerStatus = rejection?.kind === 'not-found' ? 'not-found' : 'error';
        state.offerError = rejection?.message ?? null;
      })
      .addCase(fetchNearbyOffers.pending, (state, action) => {
        state.activeOfferId = action.meta.arg.offerId;
        state.nearbyStatus = 'loading';
      })
      .addCase(fetchNearbyOffers.fulfilled, (state, action) => {
        if (state.activeOfferId !== null && state.activeOfferId !== action.meta.arg.offerId) {
          return;
        }

        state.nearby = action.payload;
        state.nearbyStatus = 'success';
      })
      .addCase(fetchNearbyOffers.rejected, (state, action) => {
        if (isAbortedRejection(action)) {
          return;
        }

        if (state.activeOfferId !== null && state.activeOfferId !== action.meta.arg.offerId) {
          return;
        }

        state.nearbyStatus = 'error';
      })
      .addCase(fetchReviews.pending, (state, action) => {
        state.activeOfferId = action.meta.arg.offerId;
        state.reviewsStatus = 'loading';
      })
      .addCase(fetchReviews.fulfilled, (state, action) => {
        if (state.activeOfferId !== null && state.activeOfferId !== action.meta.arg.offerId) {
          return;
        }

        state.reviews = action.payload;
        state.reviewsStatus = 'success';
      })
      .addCase(fetchReviews.rejected, (state, action) => {
        if (isAbortedRejection(action)) {
          return;
        }

        if (state.activeOfferId !== null && state.activeOfferId !== action.meta.arg.offerId) {
          return;
        }

        state.reviewsStatus = 'error';
      })
      // Новый отзыв - сверху списка: сервер отдаёт отзывы новыми первыми,
      // поэтому вставка в голову сохраняет порядок без пересортировки.
      // Ответ отзыва прошлого предложения после перехода не попадает в
      // список текущего (M8: общий срез и гонка перехода).
      .addCase(postReview.fulfilled, (state, action) => {
        if (state.activeOfferId !== null && state.activeOfferId !== action.meta.arg.offerId) {
          return;
        }

        state.reviews = [action.payload, ...state.reviews];
      })
      // Подтверждённое переключение избранного касается и полного
      // предложения, если оно открыто сейчас.
      .addCase(toggleFavorite.fulfilled, (state, action) => {
        if (state.offer !== null && state.offer.id === action.payload.offerId) {
          state.offer.isFavorite = action.payload.isFavorite;
        }
      });
  },
});

export const {resetOfferPage} = offerSlice.actions;
export const offerPageReducer = offerSlice.reducer;

export const selectOfferStatus = (state: {offer: OfferPageState}): OfferLoadStatus =>
  state.offer.offerStatus;
export const selectOfferError = (state: {offer: OfferPageState}): string | null =>
  state.offer.offerError;
export const selectCurrentOffer = (state: {offer: OfferPageState}): Offer | null => state.offer.offer;
export const selectNearbyOffers = (state: {offer: OfferPageState}): OfferPreview[] =>
  state.offer.nearby;
export const selectNearbyStatus = (state: {offer: OfferPageState}): SectionLoadStatus =>
  state.offer.nearbyStatus;
export const selectReviews = (state: {offer: OfferPageState}): Review[] => state.offer.reviews;
export const selectReviewsStatus = (state: {offer: OfferPageState}): SectionLoadStatus =>
  state.offer.reviewsStatus;
