import {act, renderHook} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {usePagedList} from './use-paged-list';

// Тесты H7 (TASKS.md, этап 9): список порциями с IntersectionObserver.
// jsdom не реализует IntersectionObserver - тест ставит управляемую
// заглушку: колбэк наблюдателя вызывается руками, как это сделал бы
// браузер при пересечении детектора.

interface FakeObserverInstance {
  callback: IntersectionObserverCallback;
  observedElements: Element[];
  isActive: () => boolean;
}

class FakeIntersectionObserver {
  static instances: FakeObserverInstance[] = [];

  private active = true;

  readonly observedElements: Element[] = [];

  constructor(readonly callback: IntersectionObserverCallback) {
    FakeIntersectionObserver.instances.push({
      callback,
      observedElements: this.observedElements,
      isActive: () => this.active,
    });
  }

  observe(element: Element): void {
    this.observedElements.push(element);
  }

  disconnect(): void {
    this.active = false;
  }

  unobserve(): void {
    // Хук использует только observe/disconnect.
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

function makeItems(count: number): string[] {
  return Array.from({length: count}, (_, index) => `item-${String(index)}`);
}

function makeEntry(isIntersecting: boolean): IntersectionObserverEntry {
  return {isIntersecting} as IntersectionObserverEntry;
}

// Срабатывание наблюдателя: как браузер, колбэк вызывается со списком
// записей, а очередь доставки может задержаться.
function fireIntersection(instance: FakeObserverInstance, isIntersecting = true): void {
  act(() => {
    instance.callback([makeEntry(isIntersecting)], {} as IntersectionObserver);
  });
}

function lastObserver(): FakeObserverInstance {
  const instance = FakeIntersectionObserver.instances.at(-1);

  if (instance === undefined) {
    throw new Error('No IntersectionObserver was created');
  }

  return instance;
}

// Детектор - реальный DOM-узел, как в разметке: колбэк-ref хука получает
// его, и эффект наблюдателя запускается.
function attachSentinel(hook: {result: {current: ReturnType<typeof usePagedList<string>>}}): void {
  const sentinel = document.createElement('div');

  act(() => {
    hook.result.current.observeSentinel(sentinel);
  });
}

function renderPaged(items: string[], resetKey: string, initialPortions?: number) {
  return renderHook(
    (props: {items: string[]; resetKey: string; initialPortions?: number}) =>
      usePagedList(props.items, 8, {
        resetKey: props.resetKey,
        initialPortions: props.initialPortions,
      }),
    {initialProps: {items, resetKey, initialPortions}},
  );
}

describe('usePagedList', () => {
  beforeEach(() => {
    FakeIntersectionObserver.instances = [];
    globalThis.IntersectionObserver =
      FakeIntersectionObserver as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    (globalThis as {IntersectionObserver?: typeof IntersectionObserver}).IntersectionObserver =
      undefined;
  });

  it('shows only the first portion and reports the rest', () => {
    const {result} = renderPaged(makeItems(20), 'paris|popular|');

    expect(result.current.visibleItems).toHaveLength(8);
    expect(result.current.portionsCount).toBe(1);
    expect(result.current.hasMore).toBe(true);
  });

  it('loads the next portion when the observer fires, up to the last one', () => {
    const rendered = renderPaged(makeItems(20), 'paris|popular|');
    const {result} = rendered;
    attachSentinel(rendered);

    fireIntersection(lastObserver());
    expect(result.current.visibleItems).toHaveLength(16);
    expect(result.current.portionsCount).toBe(2);
    expect(result.current.hasMore).toBe(true);

    fireIntersection(lastObserver());
    expect(result.current.visibleItems).toHaveLength(20);
    expect(result.current.portionsCount).toBe(3);
    expect(result.current.hasMore).toBe(false);

    // Остатка нет: детектор не наблюдается, повторы ничего не меняют.
    fireIntersection(lastObserver());
    expect(result.current.visibleItems).toHaveLength(20);
    expect(result.current.portionsCount).toBe(3);
  });

  it('starts with the restored portions (Back to a saved listing)', () => {
    const {result} = renderPaged(makeItems(24), 'paris|popular|', 3);

    expect(result.current.visibleItems).toHaveLength(24);
    expect(result.current.portionsCount).toBe(3);
    expect(result.current.hasMore).toBe(false);
  });

  it('resets to the first portion on each resetKey change: city, sort and search', () => {
    const items = makeItems(20);
    const rendered = renderPaged(items, 'Paris|popular|');
    const {result, rerender} = rendered;
    attachSentinel(rendered);

    fireIntersection(lastObserver());
    fireIntersection(lastObserver());
    expect(result.current.portionsCount).toBe(3);

    // Три независимых сброса: город, сортировка, применённый поиск.
    rerender({items, resetKey: 'Amsterdam|popular|', initialPortions: undefined});
    expect(result.current.portionsCount).toBe(1);
    expect(result.current.visibleItems).toHaveLength(8);

    fireIntersection(lastObserver());

    rerender({items, resetKey: 'Amsterdam|price-asc|', initialPortions: undefined});
    expect(result.current.portionsCount).toBe(1);

    fireIntersection(lastObserver());

    rerender({items, resetKey: 'Amsterdam|price-asc|loft', initialPortions: undefined});
    expect(result.current.portionsCount).toBe(1);
  });

  it('does not reset when the offer list is only re-ordered or flags change', () => {
    // Сигнатура сброса - состав/порядок id выдачи: наведение на карточку
    // и смена флага избранного порции не сбрасывают.
    const rendered = renderPaged(makeItems(12), 'Paris|popular|');
    const {result, rerender} = rendered;
    attachSentinel(rendered);

    fireIntersection(lastObserver());
    expect(result.current.portionsCount).toBe(2);

    // Тот же порядок id (содержимое карточек могло обновиться).
    rerender({items: makeItems(12), resetKey: 'Paris|popular|', initialPortions: undefined});
    expect(result.current.portionsCount).toBe(2);
  });

  it('disconnects the observer on unmount', () => {
    const rendered = renderPaged(makeItems(20), 'paris|popular|');
    attachSentinel(rendered);

    const observer = lastObserver();

    rendered.unmount();

    expect(observer.isActive()).toBe(false);
  });

  it('ignores a callback that was queued before the observer disconnected', () => {
    // «Докрутил и мгновенно ушёл со страницы»: колбэк уже стоял в очереди
    // браузера, когда эффект закрылся и снял наблюдателя.
    const rendered = renderPaged(makeItems(20), 'paris|popular|');
    attachSentinel(rendered);

    const observer = lastObserver();
    rendered.unmount();

    act(() => {
      observer.callback([makeEntry(true)], {} as IntersectionObserver);
    });

    expect(rendered.result.current.portionsCount).toBe(1);
  });

  it('ignores a callback queued by the previous observer after re-subscription', () => {
    // Гонка без размонтирования: смена выдачи (город) перезапускает эффект,
    // старый наблюдатель отключён, но его колбэк уже стоял в очереди.
    // Общий флаг активности новый эффект возвращает в true - и «мёртвый»
    // колбэк докладыает порцию поверх сброса к первой (замечание reviewer #4).
    const rendered = renderPaged(makeItems(20), 'Paris|popular|');
    const {result, rerender} = rendered;
    attachSentinel(rendered);

    const first = lastObserver();
    fireIntersection(first);
    expect(result.current.portionsCount).toBe(2);

    // Новый массив выдачи и новый ключ: эффект закрывается и открывается
    // заново, показ сбрасывается к первой порции.
    rerender({items: makeItems(20), resetKey: 'Amsterdam|popular|', initialPortions: undefined});
    expect(result.current.portionsCount).toBe(1);
    expect(first.isActive()).toBe(false);

    // Отложенная доставка от уже отключённого наблюдателя: порция не растёт.
    act(() => {
      first.callback([makeEntry(true)], {} as IntersectionObserver);
    });
    expect(result.current.portionsCount).toBe(1);

    // Живой наблюдатель при этом работает как обычно.
    fireIntersection(lastObserver());
    expect(result.current.portionsCount).toBe(2);
  });

  it('observes the sentinel element while there is a remainder', () => {
    const items = makeItems(20);
    const {result, rerender} = renderPaged(items, 'Paris|popular|');

    const sentinel = document.createElement('div');
    act(() => {
      result.current.observeSentinel(sentinel);
    });

    // Эффект наблюдателя подключён к живому детектору.
    expect(lastObserver().observedElements).toContain(sentinel);

    // Смена города сбрасывает порции к первой: остаток снова есть, и
    // детектор остаётся под наблюдением.
    rerender({items, resetKey: 'Cologne|popular|', initialPortions: undefined});
    expect(result.current.portionsCount).toBe(1);

    fireIntersection(lastObserver());
    expect(result.current.portionsCount).toBe(2);
  });
});
