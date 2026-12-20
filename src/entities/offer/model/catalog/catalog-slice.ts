import {createSlice} from '@reduxjs/toolkit';
import type {OfferPreview} from '../domain';
import {fetchOffers} from './fetch-offers';
import {toggleFavorite} from '../favorites/favorites-slice';

export type CatalogStatus = 'idle' | 'loading' | 'success' | 'error';

export interface CatalogState {
  offers: OfferPreview[];
  status: CatalogStatus;
}

const initialState: CatalogState = {
  offers: [],
  status: 'idle',
};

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
