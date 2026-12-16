import {createAsyncThunk, createSelector, createSlice, type PayloadAction} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import type {OfferPreview} from '@/entities/offer';
import {extractApiErrorMessage, getApiErrorStatus} from '@/shared/api/api-errors';
import {fetchOffers} from './catalog-slice';
import type {AppStoreState} from './root-state';

export type FavoritesStatus = 'idle' | 'loading' | 'success' | 'error';

export interface FavoritesState {
  favoriteIds: string[];
  favoriteIntents: Partial<Record<string, boolean>>;
  list: OfferPreview[];
  status: FavoritesStatus;
  mutationVersion: number;
  latestFetchRequestId: string | null;
  pendingFetchVersion: number;
}

const initialState: FavoritesState = {
  favoriteIds: [],
  favoriteIntents: {},
  list: [],
  status: 'idle',
  mutationVersion: 0,
  latestFetchRequestId: null,
  pendingFetchVersion: 0,
};

export const fetchFavorites = createAsyncThunk<
  OfferPreview[],
  undefined,
  {extra: AxiosInstance; state: AppStoreState; rejectValue: {message: string}}
>('favorites/fetchFavorites', async (_, {extra: api, rejectWithValue}) => {
  try {
    const {data} = await api.get<OfferPreview[]>('/favorite');

    return data;
  } catch (error) {
    return rejectWithValue({message: extractApiErrorMessage(error)});
  }
});

export interface FavoriteToggleRequest {
  offerId: string;
  status: boolean;
}

export interface FavoriteToggleResult {
  offerId: string;
  isFavorite: boolean;
}

function isAlreadyInRequestedState(status: boolean, error: unknown): boolean {
  const responseStatus = getApiErrorStatus(error);

  if (responseStatus === null) {
    return false;
  }

  return (status && responseStatus === 409) || (!status && responseStatus === 404);
}

export const toggleFavorite = createAsyncThunk<
  FavoriteToggleResult,
  FavoriteToggleRequest,
  {extra: AxiosInstance; state: AppStoreState; rejectValue: {message: string}}
>('favorites/toggleFavorite', async ({offerId, status}, {extra: api, rejectWithValue}) => {
  try {
    const {data} = await api.post<OfferPreview>(`/favorite/${offerId}/${status ? '1' : '0'}`);

    return {offerId, isFavorite: data.isFavorite};
  } catch (error) {
    if (isAlreadyInRequestedState(status, error)) {
      return {offerId, isFavorite: status};
    }

    return rejectWithValue({message: extractApiErrorMessage(error)});
  }
});

const favoritesSlice = createSlice({
  name: 'favorites',
  initialState,
  reducers: {
    setFavoriteIntent(state, action: PayloadAction<{offerId: string; isFavorite: boolean}>) {
      state.favoriteIntents[action.payload.offerId] = action.payload.isFavorite;
    },
    clearFavoriteIntent(state, action: PayloadAction<string>) {
      state.favoriteIntents = Object.fromEntries(
        Object.entries(state.favoriteIntents).filter(([offerId]) => offerId !== action.payload),
      );
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchFavorites.pending, (state, action) => {
        state.status = 'loading';
        state.latestFetchRequestId = action.meta.requestId;
        state.pendingFetchVersion = state.mutationVersion;
      })
      .addCase(fetchFavorites.fulfilled, (state, action) => {
        const requestId = action.meta.requestId;
        const isManual = requestId === '';

        if (!isManual && requestId !== state.latestFetchRequestId) {
          return;
        }

        state.list = action.payload;

        if (isManual || state.mutationVersion === state.pendingFetchVersion) {
          state.favoriteIds = action.payload.map((offer) => offer.id);
        }

        if (isManual) {
          state.latestFetchRequestId = null;
        }

        state.status = 'success';
      })
      .addCase(fetchFavorites.rejected, (state, action) => {
        const requestId = action.meta.requestId;

        if (requestId !== '' && requestId !== state.latestFetchRequestId) {
          return;
        }

        if (requestId === '') {
          state.latestFetchRequestId = null;
        }

        state.status = 'error';
      })
      .addCase(fetchOffers.fulfilled, (state, action) => {
        if (state.status !== 'idle') {
          return;
        }

        state.favoriteIds = action.payload
          .filter((offer) => offer.isFavorite)
          .map((offer) => offer.id);
      })
      .addCase(toggleFavorite.fulfilled, (state, action) => {
        const {offerId, isFavorite} = action.payload;

        state.mutationVersion += 1;
        state.favoriteIds = isFavorite
          ? [...new Set([...state.favoriteIds, offerId])]
          : state.favoriteIds.filter((id) => id !== offerId);
      });
  },
});

export const {setFavoriteIntent, clearFavoriteIntent} = favoritesSlice.actions;
export const favoritesReducer = favoritesSlice.reducer;

export const selectConfirmedFavoriteIds = (state: {favorites: FavoritesState}): string[] =>
  state.favorites.favoriteIds;
export const selectFavoriteIds = createSelector(
  [
    selectConfirmedFavoriteIds,
    (state: {favorites: FavoritesState}) => state.favorites.favoriteIntents,
  ],
  (confirmedIds, intents) => {
    const intentIds = Object.keys(intents);

    if (intentIds.length === 0) {
      return confirmedIds;
    }

    const displayedIds = confirmedIds.filter((id) => intents[id] !== false);

    for (const [id, isFavorite] of Object.entries(intents)) {
      if (isFavorite && !displayedIds.includes(id)) {
        displayedIds.push(id);
      }
    }

    return displayedIds;
  },
);
export const selectFavoritesList = (state: {favorites: FavoritesState}): OfferPreview[] =>
  state.favorites.list;
export const selectFavoritesStatus = (state: {favorites: FavoritesState}): FavoritesStatus =>
  state.favorites.status;
