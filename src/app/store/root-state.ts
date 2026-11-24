// Корневое состояние хранилища (этап 9): типы всех slice-ов в одном
// месте, чтобы thunk-и и селекторы ссылались на общую форму состояния
// без цикла «slice -> store -> slice». Срезы разделены по предметным
// областям (Д17): сессия, каталог предложений, выбранный город,
// избранное, данные страницы предложения.

import type {AuthState} from './auth-slice';
import type {CatalogState} from './catalog-slice';
import type {CityState} from './city-slice';
import type {FavoritesState} from './favorites-slice';
import type {OfferPageState} from './offer-slice';

export interface AppStoreState {
  auth: AuthState;
  catalog: CatalogState;
  city: CityState;
  favorites: FavoritesState;
  offer: OfferPageState;
}
