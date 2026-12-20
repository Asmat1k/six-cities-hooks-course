import {configureStore} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import {api as defaultApi} from '@/shared/api/api';
import {authReducer} from '@/entities/user';
import {catalogReducer, favoritesReducer, offerPageReducer} from '@/entities/offer';
import {cityReducer} from '@/entities/city';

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
export type AppStoreState = ReturnType<AppStore['getState']>;
