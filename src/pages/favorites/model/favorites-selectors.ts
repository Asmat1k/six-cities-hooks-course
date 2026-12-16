import {createSelector} from '@reduxjs/toolkit';
import type {OfferPreview} from '@/entities/offer';

// Модель избранного (этап 9, Д18): видимый список и группы по городам -
// createSelector. Видимость строится по подтверждённому множеству id из
// Redux (H9/M5): useOptimistic отвечает только за иконку кнопки, а список
// /favorites обновляется после подтверждения POST.

export const selectVisibleFavoriteOffers = createSelector(
  [
    (offers: readonly OfferPreview[]) => offers,
    (_offers: readonly OfferPreview[], favoriteIds: readonly string[]) => favoriteIds,
  ],
  (offers, favoriteIds) => {
    const confirmed = new Set(favoriteIds);

    return offers.filter((offer) => confirmed.has(offer.id));
  },
);

export interface FavoriteCityGroup {
  city: string;
  offers: OfferPreview[];
}

// Группировка по городам - порядок групп следует порядку списка.
export const selectFavoriteCityGroups = createSelector(
  [(offers: readonly OfferPreview[]) => offers],
  (offers) => {
    const groups: FavoriteCityGroup[] = [];

    for (const offer of offers) {
      const existingGroup = groups.find((group) => group.city === offer.city.name);

      if (existingGroup !== undefined) {
        existingGroup.offers.push(offer);
      } else {
        groups.push({city: offer.city.name, offers: [offer]});
      }
    }

    return groups;
  },
);
