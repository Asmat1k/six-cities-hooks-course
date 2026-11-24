import {createSelector} from '@reduxjs/toolkit';
import type {OfferPreview} from '@/entities/offer';
import type {FavoriteIntents} from '@/hooks/use-optimistic-favorite/use-optimistic-favorite';

// Модель избранного (этап 9, Д18): видимый список и группы по городам -
// createSelector. Видимость строится по тому же оптимистичному
// представлению, что и счётчик шапки: подтверждённое множество id из
// Redux ± активные намерения (H9) - удалённая карточка исчезает сразу,
// не дожидаясь подтверждения.

export const selectVisibleFavoriteOffers = createSelector(
  [
    (offers: readonly OfferPreview[]) => offers,
    (_offers: readonly OfferPreview[], favoriteIds: readonly string[]) => favoriteIds,
    (
      _offers: readonly OfferPreview[],
      _favoriteIds: readonly string[],
      intents: FavoriteIntents,
    ) => intents,
  ],
  (offers, favoriteIds, intents) => {
    const confirmed = new Set(favoriteIds);

    return offers.filter((offer) => intents[offer.id] ?? confirmed.has(offer.id));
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
