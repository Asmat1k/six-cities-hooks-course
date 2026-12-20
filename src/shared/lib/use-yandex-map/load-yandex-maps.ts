import type {YMap, YMapListener, YMapDefaultFeaturesLayer, YMapDefaultSchemeLayer, YMapMarker} from '@yandex/ymaps3-types';

export interface YandexMapsApi {
  ready: Promise<void>;
  YMap: typeof YMap;
  YMapDefaultSchemeLayer: typeof YMapDefaultSchemeLayer;
  YMapDefaultFeaturesLayer: typeof YMapDefaultFeaturesLayer;
  YMapListener: typeof YMapListener;
  YMapMarker: typeof YMapMarker;
}

declare global {
  interface Window {
    ymaps3?: YandexMapsApi;
  }
}

const API_SCRIPT_URL = 'https://api-maps.yandex.ru/v3/';

let apiPromise: Promise<YandexMapsApi> | null = null;

function resetLoaderCache() {
  apiPromise = null;
}

export function loadYandexMapsApi(apiKey: string): Promise<YandexMapsApi> {
  if (apiPromise !== null) {
    return apiPromise;
  }

  apiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${API_SCRIPT_URL}?apikey=${encodeURIComponent(apiKey)}&lang=en_US`;
    script.async = true;

    script.onload = () => {
      const api = window.ymaps3;

      if (api === undefined) {
        resetLoaderCache();
        reject(new Error('The Yandex Maps script did not define the ymaps3 global.'));
        return;
      }

      api.ready.then(
        () => {
          resolve(api);
        },
        () => {
          resetLoaderCache();
          reject(new Error('The Yandex Maps API failed to initialize.'));
        },
      );
    };

    script.onerror = () => {
      resetLoaderCache();
      reject(new Error('Failed to load the Yandex Maps script.'));
    };

    document.head.append(script);
  });

  return apiPromise;
}
