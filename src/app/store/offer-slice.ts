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

export type OfferLoadStatus = 'idle' | 'loading' | 'success' | 'error' | 'not-found';
export type SectionLoadStatus = 'idle' | 'loading' | 'success' | 'error';

export interface OfferPageState {
  offerStatus: OfferLoadStatus;
  activeOfferId: string | null;
  offer: Offer | null;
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
  retriable: boolean;
}

export const OFFER_NOT_FOUND_MESSAGE = 'We could not find this offer.';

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
      .addCase(postReview.fulfilled, (state, action) => {
        if (state.activeOfferId !== null && state.activeOfferId !== action.meta.arg.offerId) {
          return;
        }

        state.reviews = [action.payload, ...state.reviews];
      })
      .addCase(toggleFavorite.fulfilled, (state, action) => {
        const {offerId, isFavorite} = action.payload;

        if (state.offer !== null && state.offer.id === offerId) {
          state.offer.isFavorite = isFavorite;
        }

        state.nearby = state.nearby.map((offer) =>
          offer.id === offerId ? {...offer, isFavorite} : offer,
        );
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
