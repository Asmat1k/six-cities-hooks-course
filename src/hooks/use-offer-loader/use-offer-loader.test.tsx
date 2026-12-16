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
//
// H11 (этап 9): бюджет автоповторов принадлежит id и обнуляется при его
// смене; офлайн приостанавливает запланированный повтор; возврат сети
// запускает ровно один повторный цикл АКТУАЛЬНОГО предложения - без
// второго параллельного таймера, без повтора 404 и без запросов к
// покинутому id. Статус сети переключается свойством navigator.onLine и
// настоящими событиями online/offline окна.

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

// Переключение статуса сети: свойство navigator.onLine и настоящее
// событие online/offline (его слушает useOnlineStatus).
function setOnline(nextOnline: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', {
    value: nextOnline,
    configurable: true,
  });

  act(() => {
    window.dispatchEvent(new Event(nextOnline ? 'online' : 'offline'));
  });
}

function countOfferRequests(loader: RenderedLoader, id: string): number {
  return loader.testStore.mock.history.get.filter((entry) => entry.url?.endsWith(`/offers/${id}`))
    .length;
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window.navigator, 'onLine', {value: true, configurable: true});
});

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(window.navigator, 'onLine', {value: true, configurable: true});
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

  it('auto-retries a 5xx server response up to OFFER_RETRY_LIMIT (H2, TASKS.md:234)', async () => {
    const loader = renderOfferLoader('1');

    // 503 - сервер недоступен. По H2 это случай автоповтора (в отличие от
    // 4xx). На исходном коде offer-slice помечает такой отказ как
    // не-повторяемый (только isNetworkError), поэтому автоповтора нет и
    // запросов остаётся 1 вместо 1 + OFFER_RETRY_LIMIT -> тест красный.
    loader.testStore.mock.onGet('/offers/1').reply(503);
    loader.testStore.mock.onGet('/offers/1/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/1').reply(200, []);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    for (let attempt = 1; attempt <= OFFER_RETRY_LIMIT; attempt += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS + 10);
      });
    }

    const offerRequests = () =>
      loader.testStore.mock.history.get.filter((entry) => entry.url?.endsWith('/offers/1'));

    // Ещё одна пауза за лимитом: автоповтор обязан остановиться на retries,
    // новых запросов нет (иначе бесконечный повтор тоже показал бы 3).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS + 10);
    });

    // Начальный запрос + максимум `retries` автоповторов, затем - только вручную.
    expect(offerRequests()).toHaveLength(1 + OFFER_RETRY_LIMIT);
    expect(loader.getResult().status).toBe('error');
  });

  it('auto-retries a request timeout up to OFFER_RETRY_LIMIT (H2, TASKS.md:234)', async () => {
    const loader = renderOfferLoader('1');

    // Таймаут (нет ответа) - случай автоповтора, как сетевой сбой.
    loader.testStore.mock.onGet('/offers/1').timeout();
    loader.testStore.mock.onGet('/offers/1/nearby').timeout();
    loader.testStore.mock.onGet('/comments/1').timeout();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    for (let attempt = 1; attempt <= OFFER_RETRY_LIMIT; attempt += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS + 10);
      });
    }

    const offerRequests = () =>
      loader.testStore.mock.history.get.filter((entry) => entry.url?.endsWith('/offers/1'));

    // Ещё одна пауза за лимитом: повторы обязаны остановиться на retries.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS + 10);
    });

    // Ровно 1 начальный + `retries` автоповторов (при OFFER_RETRY_LIMIT=2 - 3).
    expect(offerRequests()).toHaveLength(1 + OFFER_RETRY_LIMIT);
    expect(loader.getResult().status).toBe('error');
  });

  it('does not auto-retry a server answer that is not 404', async () => {
    const loader = renderOfferLoader('1');

    // 403 - ответ сервера, а не обрыв сети и не 5xx: автоповтора не будет.
    loader.testStore.mock.onGet('/offers/1').reply(403);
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

  it('resets the auto-retry budget for a new id after exhausting it', async () => {
    // Первый id сжёг весь бюджет автоповторов (1 + 3 попытки). Смена id
    // начинает НОВЫЙ цикл с чистым листом: у второго id свой запас.
    const loader = renderOfferLoader('1');

    loader.testStore.mock.onGet('/offers/1').networkError();
    loader.testStore.mock.onGet('/offers/1/nearby').networkError();
    loader.testStore.mock.onGet('/comments/1').networkError();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * (OFFER_RETRY_LIMIT + 2));
    });

    expect(countOfferRequests(loader, '1')).toBe(1 + OFFER_RETRY_LIMIT);
    expect(loader.getResult().status).toBe('error');

    // resetHandlers, а не reset: история запросов нужна для подсчёта.
    loader.testStore.mock.resetHandlers();
    loader.testStore.mock.onGet('/offers/2').networkError();
    loader.testStore.mock.onGet('/offers/2/nearby').networkError();
    loader.testStore.mock.onGet('/comments/2').networkError();

    act(() => {
      loader.rerenderWithId('2');
    });

    // Второй id сетевым сбоям отвечает тем же бюджетом: снова 1 + 3.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * (OFFER_RETRY_LIMIT + 2));
    });

    expect(countOfferRequests(loader, '2')).toBe(1 + OFFER_RETRY_LIMIT);
  });

  it('pauses retries while offline and resumes the current id once online', async () => {
    // Сеть пропала ДО запроса: сбой произошёл уже без сети. Попытки не
    // «жгутся» вслепую - хук ждёт возврата сети.
    const loader = renderOfferLoader('1');

    setOnline(false);

    loader.testStore.mock.onGet('/offers/1').networkError();
    loader.testStore.mock.onGet('/offers/1/nearby').networkError();
    loader.testStore.mock.onGet('/comments/1').networkError();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * (OFFER_RETRY_LIMIT + 3));
    });

    // Одна попытка, автоповторов не было вовсе - офлайн-пауза.
    expect(countOfferRequests(loader, '1')).toBe(1);
    expect(loader.getResult().status).toBe('error');

    // Сеть вернулась: ровно один повторный цикл - без параллельного
    // таймера и без «жжения» оставшегося бюджета. resetHandlers, а не
    // reset: история запросов нужна для подсчёта.
    loader.testStore.mock.resetHandlers();
    respondOffer(loader.testStore.mock, '1', makeOffer('1'));
    loader.testStore.mock.onGet('/offers/1/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/1').reply(200, []);

    setOnline(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * 2);
    });

    expect(countOfferRequests(loader, '1')).toBe(2);
    expect(loader.getResult().status).toBe('success');
    expect(loader.getResult().offer?.id).toBe('1');
  });

  it('freezes a scheduled retry timer when the network drops mid-pause', async () => {
    // Сбой произошёл при живой сети: таймер автоповтора уже запланирован.
    // Офлайн замораживает его, попытка не сгорает.
    const loader = renderOfferLoader('1');

    loader.testStore.mock.onGet('/offers/1').networkError();
    loader.testStore.mock.onGet('/offers/1/nearby').networkError();
    loader.testStore.mock.onGet('/comments/1').networkError();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // Сеть уходит до истечения паузы.
    setOnline(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * (OFFER_RETRY_LIMIT + 3));
    });

    // Таймер снят: слепых попыток не было.
    expect(countOfferRequests(loader, '1')).toBe(1);

    // Возврат сети: ровно один повтор - и на этот раз успешный.
    loader.testStore.mock.resetHandlers();
    respondOffer(loader.testStore.mock, '1', makeOffer('1'));
    loader.testStore.mock.onGet('/offers/1/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/1').reply(200, []);

    setOnline(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * 2);
    });

    expect(countOfferRequests(loader, '1')).toBe(2);
    expect(loader.getResult().status).toBe('success');
  });

  it('does not resume a 404 or a cancelled request when the network returns', async () => {
    // 404 - не сетевой сбой: ожидания сети он не оставляет.
    const loader = renderOfferLoader('missing');

    setOnline(false);

    loader.testStore.mock.onGet('/offers/missing').reply(404);
    loader.testStore.mock.onGet('/offers/missing/nearby').reply(404);
    loader.testStore.mock.onGet('/comments/missing').reply(404);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * 3);
    });

    expect(loader.getResult().status).toBe('not-found');

    setOnline(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * 3);
    });

    // Ни одного дополнительного запроса после возврата сети.
    expect(countOfferRequests(loader, 'missing')).toBe(1);
    expect(loader.getResult().status).toBe('not-found');
  });

  it('does not send requests for an abandoned id when the network returns', async () => {
    // Сетевой сбой первого id случился без сети; пользователь ушёл на
    // второй id ещё до возврата сети. Возобновить можно только АКТУАЛЬНОЕ
    // предложение - покинутое не запрашивается.
    const loader = renderOfferLoader('1');

    setOnline(false);

    loader.testStore.mock.onGet('/offers/1').networkError();
    loader.testStore.mock.onGet('/offers/1/nearby').networkError();
    loader.testStore.mock.onGet('/comments/1').networkError();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // Смена id до возврата сети: новый цикл отменяет ожидание первого.
    // Второй id тоже сболит по сети - офлайн держит.
    loader.testStore.mock.onGet('/offers/2').networkError();
    loader.testStore.mock.onGet('/offers/2/nearby').networkError();
    loader.testStore.mock.onGet('/comments/2').networkError();

    act(() => {
      loader.rerenderWithId('2');
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    // Офлайн ещё держит: оба цикла упали, второй ждёт сети.
    expect(loader.getResult().status).toBe('error');

    // Сеть вернулась: сеть оживает только для актуального id.
    loader.testStore.mock.resetHandlers();
    respondOffer(loader.testStore.mock, '2', makeOffer('2'));
    loader.testStore.mock.onGet('/offers/2/nearby').reply(200, NEARBY);
    loader.testStore.mock.onGet('/comments/2').reply(200, []);

    setOnline(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFER_RETRY_PAUSE_MS * 2);
    });

    expect(countOfferRequests(loader, '1')).toBe(1);
    expect(countOfferRequests(loader, '2')).toBe(2);
    expect(loader.getResult().status).toBe('success');
    expect(loader.getResult().offer?.id).toBe('2');
  });
});
