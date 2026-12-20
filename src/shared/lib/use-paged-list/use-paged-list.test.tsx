import {act, renderHook} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {usePagedList} from './use-paged-list';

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
    void 0;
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
    const rendered = renderPaged(makeItems(12), 'Paris|popular|');
    const {result, rerender} = rendered;
    attachSentinel(rendered);

    fireIntersection(lastObserver());
    expect(result.current.portionsCount).toBe(2);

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
    const rendered = renderPaged(makeItems(20), 'Paris|popular|');
    const {result, rerender} = rendered;
    attachSentinel(rendered);

    const first = lastObserver();
    fireIntersection(first);
    expect(result.current.portionsCount).toBe(2);

    rerender({items: makeItems(20), resetKey: 'Amsterdam|popular|', initialPortions: undefined});
    expect(result.current.portionsCount).toBe(1);
    expect(first.isActive()).toBe(false);

    act(() => {
      first.callback([makeEntry(true)], {} as IntersectionObserver);
    });
    expect(result.current.portionsCount).toBe(1);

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

    expect(lastObserver().observedElements).toContain(sentinel);

    rerender({items, resetKey: 'Cologne|popular|', initialPortions: undefined});
    expect(result.current.portionsCount).toBe(1);

    fireIntersection(lastObserver());
    expect(result.current.portionsCount).toBe(2);
  });
});
