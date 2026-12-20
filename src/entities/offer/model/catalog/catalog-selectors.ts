import {createSelector} from '@reduxjs/toolkit';
import type {OfferPreview} from '../domain';
import {selectOffers} from './catalog-slice';

export const selectOffersByCity = createSelector(
  [selectOffers, (_state: Parameters<typeof selectOffers>[0], cityName: string) => cityName],
  (offers: OfferPreview[], cityName: string) => offers.filter((offer) => offer.city.name === cityName),
);
