import MockAdapter from 'axios-mock-adapter';
import {api} from '@/shared/api/api';
import {configureAppStore, type AppStore} from './store';

// Фабрика тестового хранилища для тестов срезов и хуков (этапы 7-9).
// Экземпляр axios - общий с приложением (singleton из shared/api, со своим
// перехватчиком X-Token): axios-mock-adapter ставится на него же, и все
// thunk-и тестового хранилища видят подменённый сервер (Д27). Vitest
// запускает файлы в отдельных воркерах - у каждого файла свой экземпляр
// модуля, сценарии между файлами не пересекаются.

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
