import {createSelector} from '@reduxjs/toolkit';
import type {OfferPreview} from '@/entities/offer';
import type {SortValue} from './sort-offers';
import {sortOffers} from './sort-offers';

// Модели главной страницы (этап 9, Д18): производные данные - через
// createSelector, чтобы наведение на карточку (смена activeOfferId) и
// правки поля поиска не пересобирали выдачу и точки карты.

function filterByTitle(offers: readonly OfferPreview[], query: string): OfferPreview[] {
  if (query === '') {
    return [...offers];
  }

  const needle = query.toLowerCase();

  return offers.filter((offer) => offer.title.toLowerCase().includes(needle));
}

// Видимая выдача: фильтр по названию + сортировка. Источник правды для
// `q` и `sort` - адресная строка (H4), сюда они приходят параметрами.
export const selectVisibleOffers = createSelector(
  [
    (offers: readonly OfferPreview[]) => offers,
    (_offers: readonly OfferPreview[], query: string) => query,
    (_offers: readonly OfferPreview[], _query: string, sortValue: SortValue) => sortValue,
  ],
  (offers, query, sortValue) => sortOffers(filterByTitle(offers, query), sortValue),
);

// Точки карты: все предложения города (поиск и сортировка карту не
// трогают - по ТЗ меняется только список).
export const selectMapPoints = createSelector(
  [(offers: readonly OfferPreview[]) => offers],
  (offers) => offers.map((offer) => ({id: offer.id, location: offer.location})),
);
