import {act, renderHook} from '@testing-library/react';
import type {ReactNode} from 'react';
import {Provider} from 'react-redux';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Offer, OfferPreview, Review} from '@/entities/offer';
import {useOfferLoader, OFFER_RETRY_PAUSE_MS} from './use-offer-loader';
import {selectOfferStatus} from '@/app/store';
import {createTestStore, type TestStore} from '@/app/store/create-test-store';
import {OFFER_RETRY_LIMIT} from '@/shared/config/variant';

// Тесты H2 (TASKS.md, этап 7): гонки запросов при быстрой смене id,
// отмена при размонтировании, отмена - не ошибка, 404 -> not-found,
// автоповтор ровно OFFER_RETRY_LIMIT раз (вариант 3: 3), затем только
// вручную. Сервер подменяется axios-mock-adapter на собственном
// экземпляре axios тестового хранилища.

function makeOffer(id: string): Offer {
  return {
    id,
    title: `Offer ${id}`,
    type: 'apartment',
    price: 120,
    city: {
      name: 'Paris',
      location: {latitude: 48.85661, longitude: 2.35222, zoom: 10},
    },
    location: {latitude: 48.85661, longitude: 2.35222, zoom: 12},
    isFavorite: false,
    isPremium: false,
    rating: 4.8,
    description: 'A quiet place.',
    bedrooms: 1,
    goods: ['Wifi'],
    host: {name: 'Max', avatarUrl: '/img/avatars/user-1.svg', isPro: false},
    images: ['/img/offers/6.jpg'],
    maxAdults: 2,
  };
}

function makeReview(id: string): Review {
  return {
    id,
    date: '2026-11-24T12:00:00.000Z',
    user: {name: 'Max', avatarUrl: '/img/avatars/user-1.svg', isPro: false},
    comment: 'A quiet cozy place with everything we needed for the weekend.',
    rating: 5,
  };
}

const NEARBY: OfferPreview[] = [];

interface RenderedLoader {
  rerenderWithId: (id: string) => void;
  unmount: () => void;
  getResult: () => ReturnType<typeof useOfferLoader>;
  testStore: TestStore;
}

function renderOfferLoader(initialId: string): RenderedLoader {
  const testStore = createTestStore();

  function Wrapper({children}: {children: ReactNode}) {
    return <Provider store={testStore.store}>{children}</Provider>;
  }

  const {result, rerender, unmount} = renderHook((id: string) => useOfferLoader(id), {
    initialProps: initialId,
    wrapper: Wrapper,
  });

  return {
    rerenderWithId: (id: string) => {
      rerender(id);
    },
    unmount,
    getResult: () => result.current,
    testStore,
  };
}

function respondOffer(mock: TestStore['mock'], id: string, offer: Offer, delayMs = 0): void {
  mock.onGet(`/offers/${id}`).reply(() =>
    new Promise((resolve) => {
      setTimeout(() => {
        resolve([200, offer]);
      }, delayMs);
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe('useOfferLoader', () => {
  it('loads the offer, neighbors and reviews in one cycle', async () => {
    const loader = renderOfferLoader('1');
    const offer = makeOffer('1');

    loader.testStore.mock.onGet('/offers/1').reply(200, offer);
    loader.testStore.mock.onGet('/offers/1/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/1').reply(200, [makeReview('r1')]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const value = loader.getResult();

    expect(value.status).toBe('success');
    expect(value.offer).toEqual(offer);
    expect(value.nearby).toEqual(NEARBY);
    expect(value.reviews).toHaveLength(1);
    expect(value.error).toBeNull();
  });

  it('never shows a stale offer: the late first answer loses to the second id', async () => {
    // Гонка из README («Как увидеть гонку запросов»): первый id отвечает
    // медленно, пользователь уже открыл второй.
    const loader = renderOfferLoader('slow');
    const slowOffer = makeOffer('slow');
    const fastOffer = makeOffer('fast');

    respondOffer(loader.testStore.mock, 'slow', slowOffer, 5000);
    loader.testStore.mock.onGet('/offers/slow/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/slow').reply(200, []);
    respondOffer(loader.testStore.mock, 'fast', fastOffer, 10);
    loader.testStore.mock.onGet('/offers/fast/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/fast').reply(200, []);

    // Пользователь переключается на второй id до ответа первого.
    act(() => {
      loader.rerenderWithId('fast');
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    const value = loader.getResult();

    expect(value.status).toBe('success');
    expect(value.offer?.id).toBe('fast');

    // Поздний ответ первого id не должен ничего перезаписать.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(loader.getResult().offer?.id).toBe('fast');
    expect(loader.getResult().error).toBeNull();
  });

  it('cancels the in-flight requests on unmount without turning into an error', async () => {
    const loader = renderOfferLoader('1');

    // Объект-держатель: TS не сужает тип свойства после объявления,
    // поэтому вызов через свойство не требует as-приведения.
    const deferred: {reject: null | ((error: Error) => void)} = {reject: null};
    loader.testStore.mock.onGet('/offers/1').reply(
      () =>
        new Promise((_resolve, reject) => {
          deferred.reject = reject;
        }),
    );
    loader.testStore.mock.onGet('/offers/1/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/1').reply(200, []);

    // Запрос улетел, ответа ещё нет.
    await vi.waitFor(() => {
      expect(deferred.reject).not.toBeNull();
    });

    loader.unmount();

    // «Сеть» отвечает ошибкой уже после ухода со страницы: отмена должна
    // проглотить её - хук не обязан (и не может) показать ошибку.
    deferred.reject?.(new Error('canceled'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(selectOfferStatus(loader.testStore.store.getState())).not.toBe('error');
    expect(selectOfferStatus(loader.testStore.store.getState())).not.toBe('not-found');
  });

  it('maps 404 to not-found for the page 404 screen', async () => {
    const loader = renderOfferLoader('missing');

    loader.testStore.mock.onGet('/offers/missing').reply(404);
    loader.testStore.mock.onGet('/offers/missing/nearby').reply(404);
    loader.testStore.mock.onGet('/comments/missing').reply(404);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(loader.getResult().status).toBe('not-found');
    expect(loader.getResult().offer).toBeNull();
  });

  it('auto-retries a network failure OFFER_RETRY_LIMIT times, then only manually', async () => {
    const loader = renderOfferLoader('1');

    loader.testStore.mock.onGet('/offers/1').networkError();
    loader.testStore.mock.onGet('/offers/1/nearby').networkError();
    loader.testStore.mock.onGet('/comments/1').networkError();

    // Первая попытка + OFFER_RETRY_LIMIT автоповторов с паузой.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    for (let attempt = 1; attempt <= OFFER_RETRY_LIMIT; attempt += 1) {
      // Запрос с паузой: попытка attempt уже ушла, ждём её провала и
      // планирования следующей.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS + 10);
      });
    }

    const offerRequests = () =>
      loader.testStore.mock.history.get.filter((entry) => entry.url?.endsWith('/offers/1'));

    // 1 попытка + 3 автоповтора (вариант 3), дальше - только руками.
    expect(offerRequests()).toHaveLength(1 + OFFER_RETRY_LIMIT);
    expect(loader.getResult().status).toBe('error');
    expect(loader.getResult().error).not.toBeNull();

    // Ещё немного времени: новых запросов нет.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * 3);
    });
    expect(offerRequests()).toHaveLength(1 + OFFER_RETRY_LIMIT);

    // Ручной повтор: новый цикл с запасом автоповторов. Сеть ожила.
    loader.testStore.mock.reset();
    loader.testStore.mock.onGet('/offers/1').reply(200, makeOffer('1'));
    loader.testStore.mock.onGet('/offers/1/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/1').reply(200, []);

    act(() => {
      loader.getResult().retry();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(loader.getResult().status).toBe('success');
    expect(loader.getResult().offer?.id).toBe('1');
  });

  it('does not auto-retry a server answer that is not 404', async () => {
    const loader = renderOfferLoader('1');

    // 500 - ответ сервера, а не сетевой обрыв: автоповтора не будет.
    loader.testStore.mock.onGet('/offers/1').reply(500);
    loader.testStore.mock.onGet('/offers/1/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/1').reply(200, []);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * 3);
    });

    const offerRequests = () =>
      loader.testStore.mock.history.get.filter((entry) => entry.url?.endsWith('/offers/1'));

    expect(offerRequests()).toHaveLength(1);
    expect(loader.getResult().status).toBe('error');
  });
});
