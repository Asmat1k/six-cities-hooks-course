import {createAsyncThunk, createSlice} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import type {OfferPreview} from '@/entities/offer';
import {extractApiErrorMessage} from '@/shared/api/api-errors';
import type {AppStoreState} from './root-state';
import {toggleFavorite} from './favorites-slice';

// Каталог предложений (этап 7): список грузится с сервера GET /offers.
// Статус - для спиннера и экрана ошибки на главной; сам список остаётся
// в состоянии, чтобы повторная загрузка не мигала пустым списком.

export type CatalogStatus = 'idle' | 'loading' | 'success' | 'error';

export interface CatalogState {
  offers: OfferPreview[];
  status: CatalogStatus;
}

const initialState: CatalogState = {
  offers: [],
  status: 'idle',
};

export const fetchOffers = createAsyncThunk<
  OfferPreview[],
  undefined,
  {extra: AxiosInstance; state: AppStoreState; rejectValue: {message: string}}
>('catalog/fetchOffers', async (_, {extra: api, rejectWithValue}) => {
  try {
    const {data} = await api.get<OfferPreview[]>('/offers');

    return data;
  } catch (error) {
    return rejectWithValue({message: extractApiErrorMessage(error)});
  }
});

const catalogSlice = createSlice({
  name: 'catalog',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchOffers.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchOffers.fulfilled, (state, action) => {
        state.offers = action.payload;
        state.status = 'success';
      })
      .addCase(fetchOffers.rejected, (state) => {
        state.status = 'error';
      })
      // Ответ POST /favorite подтверждает новое состояние избранного (H9):
      // каталог сразу показывает подтверждённый флаг, не дожидаясь перезагрузки.
      .addCase(toggleFavorite.fulfilled, (state, action) => {
        const target = state.offers.find((offer) => offer.id === action.payload.offerId);

        if (target !== undefined) {
          target.isFavorite = action.payload.isFavorite;
        }
      });
  },
});

export const catalogReducer = catalogSlice.reducer;

export const selectOffers = (state: {catalog: CatalogState}): OfferPreview[] => state.catalog.offers;
export const selectCatalogStatus = (state: {catalog: CatalogState}): CatalogStatus => state.catalog.status;
