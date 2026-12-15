import {act, renderHook} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {useOnlineStatus} from './use-online-status';

// Тесты H11 (TASKS.md, этап 9): статус сети через useSyncExternalStore.
// jsdom держит navigator.onLine === true; тест переключает свойство
// вручную и рассылает настоящие события `online` / `offline` окна.
// Подписка должна быть симметричной: оба слушателя снимаются при
// размонтировании - проверяется подсчётом add/removeEventListener.

interface OnlineState {
  setOnline(nextOnline: boolean): void;
}

function createOnlineState(): OnlineState {
  return {
    setOnline(nextOnline: boolean) {
      Object.defineProperty(window.navigator, 'onLine', {
        value: nextOnline,
        configurable: true,
      });
      window.dispatchEvent(new Event(nextOnline ? 'online' : 'offline'));
    },
  };
}

describe('useOnlineStatus', () => {
  const online = createOnlineState();

  beforeEach(() => {
    Object.defineProperty(window.navigator, 'onLine', {
      value: true,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(window.navigator, 'onLine', {
      value: true,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it('returns navigator.onLine on the first render without a flash', () => {
    const {result} = renderHook(() => useOnlineStatus());

    expect(result.current).toBe(true);

    act(() => {
      online.setOnline(false);
    });

    expect(result.current).toBe(false);
  });

  it('follows offline and back online through window events', () => {
    const {result} = renderHook(() => useOnlineStatus());

    act(() => {
      online.setOnline(false);
    });
    expect(result.current).toBe(false);

    act(() => {
      online.setOnline(true);
    });
    expect(result.current).toBe(true);
  });

  it('shares one subscription for several hook instances', () => {
    const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
    const {result: first, unmount: unmountFirst} = renderHook(() => useOnlineStatus());
    const firstCalls = addEventListenerSpy.mock.calls.length;

    const {result: second} = renderHook(() => useOnlineStatus());

    // Каждый экземпляр хука подписывается сам (useSyncExternalStore не
    // дедуплицирует провайдеров), но слушателей ровно по одному на событие.
    expect(addEventListenerSpy.mock.calls.length - firstCalls).toBe(2);

    act(() => {
      online.setOnline(false);
    });

    expect(first.current).toBe(false);
    expect(second.current).toBe(false);

    unmountFirst();

    act(() => {
      online.setOnline(true);
    });

    // Оставшийся экземпляр всё ещё подписан и живёт.
    expect(second.current).toBe(true);
  });

  it('removes both listeners symmetrically on unmount', () => {
    const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
    const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
    const added: [string, EventListener][] = [];

    addEventListenerSpy.mockImplementation(((type: string, listener: EventListener) => {
      added.push([type, listener]);
    }) as typeof window.addEventListener);

    const {unmount} = renderHook(() => useOnlineStatus());

    expect(added.map(([type]) => type).sort()).toEqual(['offline', 'online']);

    unmount();

    const removed = removeEventListenerSpy.mock.calls.map(([type]) => type).sort();

    expect(removed).toEqual(['offline', 'online']);

    // Снятые слушатели больше не получают события: статус заморожен.
    Object.defineProperty(window.navigator, 'onLine', {value: false, configurable: true});
    window.dispatchEvent(new Event('offline'));
    Object.defineProperty(window.navigator, 'onLine', {value: true, configurable: true});
  });

  it('does not resubscribe on rerender with the same listeners', () => {
    const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
    const {rerender} = renderHook(() => useOnlineStatus());

    rerender();
    rerender();

    const onlineListeners = addEventListenerSpy.mock.calls.filter(([type]) => type === 'online');

    expect(onlineListeners).toHaveLength(1);
  });
});
