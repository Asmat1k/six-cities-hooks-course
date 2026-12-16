import axios, {type AxiosInstance} from 'axios';
import {readToken} from './token';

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

  instance.interceptors.request.use((config) => {
    const token = readToken();

    if (token !== null) {
      config.headers.set('X-Token', token);
    }

    return config;
  });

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

export const api = createAPI();
