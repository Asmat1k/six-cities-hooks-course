import {createSelector} from '@reduxjs/toolkit';
import type {OfferPreview} from '@/entities/offer';
import {selectOffers} from './catalog-slice';
import type {AppStoreState} from './root-state';

export const selectOffersByCity = createSelector(
  [selectOffers, (_state: AppStoreState, cityName: string) => cityName],
  (offers: OfferPreview[], cityName: string) => offers.filter((offer) => offer.city.name === cityName),
);
