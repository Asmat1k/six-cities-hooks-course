import {appStore as createdAppStore} from './singleton';

export const appStore = createdAppStore;
export {configureAppStore} from './store';
export type {AppStore, AppDispatch, ConfigureAppStoreOptions} from './store';
export type {AppStoreState} from './root-state';

export {
  authReducer,
  checkAuth,
  login,
  logout,
  selectAuthInfo,
  selectIsCheckingAuth,
  selectVerifiedToken,
  selectLoginError,
  selectAuthCheckError,
  AUTH_LOGIN_ERROR_MESSAGE,
} from './auth-slice';
export type {AuthState, LoginCredentials, SessionCheckResult} from './auth-slice';

export {
  cityReducer,
  changeCity,
  selectCityName,
  DEFAULT_CITY_NAME,
} from './city-slice';
export type {CityState} from './city-slice';

export {
  catalogReducer,
  fetchOffers,
  selectOffers,
  selectCatalogStatus,
} from './catalog-slice';
export type {CatalogState, CatalogStatus} from './catalog-slice';

export {
  favoritesReducer,
  fetchFavorites,
  toggleFavorite,
  setFavoriteIntent,
  clearFavoriteIntent,
  selectConfirmedFavoriteIds,
  selectFavoriteIds,
  selectFavoritesList,
  selectFavoritesStatus,
} from './favorites-slice';
export type {
  FavoritesState,
  FavoriteToggleRequest,
  FavoriteToggleResult,
} from './favorites-slice';

export {
  offerPageReducer,
  fetchOffer,
  fetchNearbyOffers,
  fetchReviews,
  postReview,
  resetOfferPage,
  selectOfferStatus,
  selectOfferError,
  selectCurrentOffer,
  selectNearbyOffers,
  selectNearbyStatus,
  selectReviews,
  selectReviewsStatus,
  OFFER_NOT_FOUND_MESSAGE,
} from './offer-slice';
export type {
  OfferPageState,
  OfferLoadStatus,
  SectionLoadStatus,
  OfferRejection,
  PostReviewRequest,
} from './offer-slice';
