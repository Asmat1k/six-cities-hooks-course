import MockAdapter from 'axios-mock-adapter';
import {api} from '@/shared/api/api';
import {configureAppStore, type AppStore} from '@/app/store/store';

export interface TestStore {
  store: AppStore;
  api: typeof api;
  mock: MockAdapter;
}

export function createTestStore(): TestStore {
  const mock = new MockAdapter(api);
  const store = configureAppStore({api});

  return {store, api, mock};
}
