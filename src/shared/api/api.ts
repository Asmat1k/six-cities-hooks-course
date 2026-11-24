import axios, {type AxiosInstance} from 'axios';
import {readToken} from './token';

// Экземпляр axios для сервера «Шесть городов» (этап 7, docs/PROJECT.md,
// раздел 9): базовый адрес из переменной окружения, таймаут 5000 мс,
// токен авторизации в заголовке X-Token каждого запроса - перехватчик
// читает его из localStorage, поэтому смена сеанса после перезагрузки
// не требует пересоздания экземпляра.

const DEFAULT_API_URL = 'https://14.design.htmlacademy.pro/six-cities';
const REQUEST_TIMEOUT_MS = 5000;

export function getApiBaseUrl(): string {
  const configuredUrl = import.meta.env.VITE_API_URL;

  return configuredUrl !== undefined && configuredUrl !== '' ? configuredUrl : DEFAULT_API_URL;
}

export function createAPI(baseURL: string = getApiBaseUrl()): AxiosInstance {
  const instance = axios.create({
    baseURL,
    timeout: REQUEST_TIMEOUT_MS,
  });

  // Токен читается на каждом запросе, а не замыкается при создании:
  // вход и выход меняют его в localStorage, и перехватчик всегда
  // несёт актуальный (или ничего, для гостя).
  instance.interceptors.request.use((config) => {
    const token = readToken();

    if (token !== null) {
      config.headers.set('X-Token', token);
    }

    return config;
  });

  // Dev-задержка ответов (docs/README.md, «Как увидеть гонку запросов»):
  // ответы приходят через случайные 0-2000 мс, чтобы гонки H2 и H9 были
  // видны «на глаз» без настоящего медленного сервера. Встроена только
  // в dev-сборку: production отвечает так быстро, как отвечает сервер.
  if (import.meta.env.DEV && import.meta.env.VITE_API_JITTER === 'true') {
    const MAX_JITTER_MS = 2000;

    instance.interceptors.response.use(
      (response) =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve(response);
          }, Math.random() * MAX_JITTER_MS);
        }),
    );
  }

  return instance;
}

// Единственный экземпляр на приложение: перехватчики без состояния,
// пересоздавать не нужно. Тесты подменяют ответы через axios-mock-adapter
// и пользуются фабрикой configureAppStore({api}) для изолированных сценариев.
export const api = createAPI();
