import {createSelector} from '@reduxjs/toolkit';
import type {OfferPreview} from '@/entities/offer';
import type {SortValue} from './sort-offers/sort-offers';
import {sortOffers} from './sort-offers/sort-offers';

function filterByTitle(offers: readonly OfferPreview[], query: string): OfferPreview[] {
  if (query === '') {
    return [...offers];
  }

  const needle = query.toLowerCase();

  return offers.filter((offer) => offer.title.toLowerCase().includes(needle));
}

export const selectVisibleOffers = createSelector(
  [
    (offers: readonly OfferPreview[]) => offers,
    (_offers: readonly OfferPreview[], query: string) => query,
    (_offers: readonly OfferPreview[], _query: string, sortValue: SortValue) => sortValue,
  ],
  (offers, query, sortValue) => sortOffers(filterByTitle(offers, query), sortValue),
);

export const selectMapPoints = createSelector(
  [(offers: readonly OfferPreview[]) => offers],
  (offers) => offers.map((offer) => ({id: offer.id, location: offer.location})),
);
