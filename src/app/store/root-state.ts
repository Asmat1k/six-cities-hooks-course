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
