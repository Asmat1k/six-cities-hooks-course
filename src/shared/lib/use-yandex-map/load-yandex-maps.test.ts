import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {YandexMapsApi} from './load-yandex-maps';

interface LoaderModule {
  loadYandexMapsApi(apiKeyValue: string): Promise<YandexMapsApi>;
}

const FAKE_API = {
  ready: Promise.resolve(),
  YMap: vi.fn(),
  YMapDefaultSchemeLayer: vi.fn(),
  YMapDefaultFeaturesLayer: vi.fn(),
  YMapListener: vi.fn(),
  YMapMarker: vi.fn(),
};

describe('loadYandexMapsApi', () => {
  let loader: LoaderModule;

  beforeEach(async () => {
    vi.resetModules();
    vi.unstubAllGlobals();
    loader = await import('./load-yandex-maps');
    document.head.querySelectorAll('script').forEach((script) => {
      script.remove();
    });
  });

  it('creates a single script for two simultaneous calls', async () => {
    vi.stubGlobal('ymaps3', FAKE_API);

    const first = loader.loadYandexMapsApi('test-key');
    const second = loader.loadYandexMapsApi('test-key');

    const scripts = document.head.querySelectorAll('script[src*="api-maps.yandex.ru"]');
    expect(scripts).toHaveLength(1);

    const script = scripts[0];
    script.dispatchEvent(new Event('load'));

    expect(await first).toBe(FAKE_API);
    expect(await second).toBe(FAKE_API);
  });

  it('embeds the key and the v3 version into the script url', () => {
    void loader.loadYandexMapsApi('my test key');

    const script = document.head.querySelector('script[src*="api-maps.yandex.ru"]');

    expect(script?.getAttribute('src')).toBe(
      'https://api-maps.yandex.ru/v3/?apikey=my%20test%20key&lang=en_US',
    );
  });

  it('reuses the cached promise for later calls', async () => {
    vi.stubGlobal('ymaps3', FAKE_API);

    const first = loader.loadYandexMapsApi('test-key');

    const script = document.head.querySelector('script[src*="api-maps.yandex.ru"]');
    script?.dispatchEvent(new Event('load'));

    expect(await first).toBe(FAKE_API);

    await expect(loader.loadYandexMapsApi('test-key')).resolves.toBe(FAKE_API);
    expect(document.head.querySelectorAll('script[src*="api-maps.yandex.ru"]')).toHaveLength(1);
  });

  it('rejects when the script fails to load and allows a retry', async () => {
    const first = loader.loadYandexMapsApi('test-key');

    const script = document.head.querySelector('script[src*="api-maps.yandex.ru"]');
    script?.dispatchEvent(new Event('error'));

    await expect(first).rejects.toThrow('Failed to load the Yandex Maps script.');

    vi.stubGlobal('ymaps3', FAKE_API);
    const retry = loader.loadYandexMapsApi('test-key');
    const scripts = document.head.querySelectorAll('script[src*="api-maps.yandex.ru"]');
    expect(scripts).toHaveLength(2);

    const retryScript = scripts[1];
    retryScript.dispatchEvent(new Event('load'));
    await expect(retry).resolves.toBe(FAKE_API);
  });

  it('rejects when the script did not define the ymaps3 global', async () => {
    const promise = loader.loadYandexMapsApi('test-key');

    const script = document.head.querySelector('script[src*="api-maps.yandex.ru"]');
    script?.dispatchEvent(new Event('load'));

    await expect(promise).rejects.toThrow('did not define the ymaps3 global.');
  });
});
