import {configureStore} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import {api as defaultApi} from '@/shared/api/api';
import {authReducer} from './auth-slice';
import {catalogReducer} from './catalog-slice';
import {cityReducer} from './city-slice';
import {favoritesReducer} from './favorites-slice';
import {offerPageReducer} from './offer-slice';

// Конфигурация хранилища Redux Toolkit (этапы 6-9). Срезы разделены по
// предметным областям: сессия (auth), каталог (catalog), город (city),
// избранное (favorites), страница предложения (offer). Экземпляр axios
// передаётся thunk-ам через extraArgument (Д13): приложение использует
// единственный api-клиент, тесты - собственный экземпляр под
// axios-mock-adapter для изолированных сценариев.

export interface ConfigureAppStoreOptions {
  api?: AxiosInstance;
}

export function configureAppStore(options: ConfigureAppStoreOptions = {}) {
  const extraArgument = options.api ?? defaultApi;

  return configureStore({
    reducer: {
      auth: authReducer,
      catalog: catalogReducer,
      city: cityReducer,
      favorites: favoritesReducer,
      offer: offerPageReducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        thunk: {extraArgument},
      }),
  });
}

export type AppStore = ReturnType<typeof configureAppStore>;
export type AppDispatch = AppStore['dispatch'];
