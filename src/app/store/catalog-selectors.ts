import {createSelector} from '@reduxjs/toolkit';
import type {OfferPreview} from '@/entities/offer';
import {selectOffers} from './catalog-slice';
import type {AppStoreState} from './root-state';

// Селекторы каталога (этап 9, Д18): производные данные через createSelector.
// Фильтрация по городу мемоизирована - наведение на карточку, поиск и
// сортировка не пересобирают массив предложений, а несвязанные действия
// (статусы сеанса, страница предложения) не трогают ссылку на выдачу.

// Предложения города по имени. Имя приходит параметром: главная показывает
// ОТОБРАЖАЕМЫЙ город (M3 держит его в переходном состоянии, и список
// дорисовывается старым городом до коммита анимации).
export const selectOffersByCity = createSelector(
  [selectOffers, (_state: AppStoreState, cityName: string) => cityName],
  (offers: OfferPreview[], cityName: string) => offers.filter((offer) => offer.city.name === cityName),
);
