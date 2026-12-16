import {createAsyncThunk, createSlice} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import type {OfferPreview} from '@/entities/offer';
import {extractApiErrorMessage, getApiErrorStatus} from '@/shared/api/api-errors';
import {fetchOffers} from './catalog-slice';
import type {AppStoreState} from './root-state';

export type FavoritesStatus = 'idle' | 'loading' | 'success' | 'error';

export interface FavoritesState {
  favoriteIds: string[];
  list: OfferPreview[];
  status: FavoritesStatus;
}

const initialState: FavoritesState = {
  favoriteIds: [],
  list: [],
  status: 'idle',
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
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchFavorites.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchFavorites.fulfilled, (state, action) => {
        state.list = action.payload;
        state.favoriteIds = action.payload.map((offer) => offer.id);
        state.status = 'success';
      })
      .addCase(fetchFavorites.rejected, (state) => {
        state.status = 'error';
      })
      .addCase(fetchOffers.fulfilled, (state, action) => {
        state.favoriteIds = action.payload
          .filter((offer) => offer.isFavorite)
          .map((offer) => offer.id);
      })
      .addCase(toggleFavorite.fulfilled, (state, action) => {
        const {offerId, isFavorite} = action.payload;

        state.favoriteIds = isFavorite
          ? [...new Set([...state.favoriteIds, offerId])]
          : state.favoriteIds.filter((id) => id !== offerId);
      });
  },
});

export const favoritesReducer = favoritesSlice.reducer;

export const selectFavoriteIds = (state: {favorites: FavoritesState}): string[] =>
  state.favorites.favoriteIds;
export const selectFavoritesList = (state: {favorites: FavoritesState}): OfferPreview[] =>
  state.favorites.list;
export const selectFavoritesStatus = (state: {favorites: FavoritesState}): FavoritesStatus =>
  state.favorites.status;
