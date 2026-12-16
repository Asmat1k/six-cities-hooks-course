import {act, renderHook} from '@testing-library/react';
import {createElement} from 'react';
import type {ReactNode} from 'react';
import {StrictMode} from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  RECENT_VIEWED_STORAGE_KEY,
  normalizeRecentIds,
  useRecentlyViewed,
  type UseRecentlyViewedResult,
} from './use-recently-viewed';
import {LEGACY_STORAGE_PREFIX, STORAGE_PREFIX} from '@/shared/config/variant';

// H10 (этап 11): контракт «Recently viewed» - список ID newest-first, без
// дублей, не длиннее RECENT_VIEWED_LIMIT (4), ключ six-cities-recent.
// Хранение и миграция legacy sc-charlie-recent достаются из
// usePersistentState (H6), здесь проверяется предметная логика хука и его
// границы: пустой id, битые данные, нормализация длинной/дублированной
// истории, синхронизация двух экземпляров и атомарность двух вызовов подряд
// (finding reviewer #38: второй add не должен терять первый ID).

const LEGACY_KEY = `${LEGACY_STORAGE_PREFIX}-recent`;
const NEW_KEY = `${STORAGE_PREFIX}-recent`;

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

function StrictModeWrapper({children}: {children: ReactNode}) {
  return createElement(StrictMode, null, children);
}

function renderRecent(wrapper?: {wrapper: ({children}: {children: ReactNode}) => ReactNode}) {
  return renderHook(() => useRecentlyViewed(), wrapper);
}

function viewHook(hook: {result: {current: UseRecentlyViewedResult}}, offerId: string): void {
  act(() => {
    hook.result.current.addRecentlyViewed(offerId);
  });
}

function storedRecent(): unknown {
  const raw = window.localStorage.getItem(NEW_KEY);

  return raw === null ? null : JSON.parse(raw);
}

describe('useRecentlyViewed - контракт H10', () => {
  it('start is empty', () => {
    const {result} = renderRecent();

    expect(result.current.recentIds).toEqual([]);
  });

  it('keeps unique IDs newest-first within the limit of four (A..E + B -> B,E,D,C)', () => {
    const {result} = renderRecent();

    for (const id of ['A', 'B', 'C', 'D', 'E', 'B']) {
      viewHook({result}, id);
    }

    expect(result.current.recentIds).toEqual(['B', 'E', 'D', 'C']);
    expect(storedRecent()).toEqual(['B', 'E', 'D', 'C']);
  });

  it('ignores an empty id', () => {
    const {result} = renderRecent();

    viewHook({result}, '');

    expect(result.current.recentIds).toEqual([]);
    expect(storedRecent()).toBeNull();
  });

  it('add is idempotent for the same id (no churn on repeated views)', () => {
    const {result} = renderRecent();

    viewHook({result}, 'A');
    const writtenAfterFirst = window.localStorage.getItem(NEW_KEY);

    viewHook({result}, 'A');

    expect(result.current.recentIds).toEqual(['A']);
    expect(window.localStorage.getItem(NEW_KEY)).toBe(String(writtenAfterFirst));
  });

  it('keeps the add callback stable across re-renders', () => {
    const {result, rerender} = renderRecent();
    const before = result.current.addRecentlyViewed;

    rerender();

    expect(result.current.addRecentlyViewed).toBe(before);
  });

  it('two adds in one batch keep both IDs ordered (B,A - not [B])', () => {
    const {result} = renderRecent();

    act(() => {
      result.current.addRecentlyViewed('A');
      result.current.addRecentlyViewed('B');
    });

    expect(result.current.recentIds).toEqual(['B', 'A']);
    expect(storedRecent()).toEqual(['B', 'A']);
  });

  it('restores the history on a fresh mount (persistence across reload)', () => {
    const first = renderRecent();

    for (const id of ['A', 'B']) {
      viewHook(first, id);
    }
    first.unmount();

    const second = renderRecent();

    expect(second.result.current.recentIds).toEqual(['B', 'A']);
  });

  it('two instances in the same tab share the history', () => {
    const first = renderRecent();
    const second = renderRecent();

    viewHook(first, 'A');

    expect(second.result.current.recentIds).toEqual(['A']);
  });

  it('normalizes a long or duplicated stored history right after mount', () => {
    window.localStorage.setItem(NEW_KEY, JSON.stringify(['a', 'b', 'a', 'c', 'd', 'e', '']));

    const {result} = renderRecent();

    expect(result.current.recentIds).toEqual(['a', 'b', 'c', 'd']);

    // Нормализация закрепляется в хранилище, а не живёт только в памяти.
    expect(storedRecent()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('survives broken JSON and wrong shapes with an empty history', () => {
    window.localStorage.setItem(NEW_KEY, '{oops');

    const broken = renderRecent();

    expect(broken.result.current.recentIds).toEqual([]);
    broken.unmount();

    window.localStorage.setItem(NEW_KEY, JSON.stringify({id: 'A'}));

    const objectShape = renderRecent();

    expect(objectShape.result.current.recentIds).toEqual([]);
    objectShape.unmount();

    window.localStorage.setItem(NEW_KEY, JSON.stringify(['A', 42, null]));

    const wrongItems = renderRecent();

    expect(wrongItems.result.current.recentIds).toEqual([]);
  });
});

// Регрессия #48: при недоступном localStorage (quota/private mode)
// хук обязан дописывать историю в memory-fallback, а не перечитывать
// устаревшее хранилище; EMPTY-значение стабильно (см. 'keeps the add
// callback stable').
describe('useRecentlyViewed - storage unavailable (quota, #48)', () => {
  it('functional adds keep working through the memory fallback', () => {
    window.localStorage.setItem(NEW_KEY, JSON.stringify(['X']));

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('exceeded', 'QuotaExceededError');
    });

    try {
      const {result} = renderRecent();

      act(() => {
        result.current.addRecentlyViewed('A');
        result.current.addRecentlyViewed('B');
      });

      expect(result.current.recentIds).toEqual(['B', 'A', 'X']);
    } finally {
      setItemSpy.mockRestore();
    }
  });
});

describe('useRecentlyViewed - миграция sc-charlie-recent (H10.2)', () => {
  it('migrates the legacy key keeping the order and normalizing length', () => {
    window.localStorage.setItem(LEGACY_KEY, JSON.stringify(['l2', 'l1', 'l2', 'l3', 'l4', 'l5']));

    const {result} = renderRecent();

    expect(result.current.recentIds).toEqual(['l2', 'l1', 'l3', 'l4']);
    expect(storedRecent()).toEqual(['l2', 'l1', 'l3', 'l4']);
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('prefers a valid new key over the legacy one', () => {
    window.localStorage.setItem(NEW_KEY, JSON.stringify(['n1', 'n2']));
    window.localStorage.setItem(LEGACY_KEY, JSON.stringify(['l1']));

    const {result} = renderRecent();

    expect(result.current.recentIds).toEqual(['n1', 'n2']);
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('migrates and writes under StrictMode double mount', () => {
    window.localStorage.setItem(LEGACY_KEY, JSON.stringify(['l1', 'l2']));

    const {result} = renderRecent({wrapper: StrictModeWrapper});

    expect(result.current.recentIds).toEqual(['l1', 'l2']);
    expect(storedRecent()).toEqual(['l1', 'l2']);
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();

    viewHook({result}, 'l3');

    expect(result.current.recentIds).toEqual(['l3', 'l1', 'l2']);
  });
});

describe('normalizeRecentIds', () => {
  it('drops empty strings and duplicates and caps at RECENT_VIEWED_LIMIT', () => {
    expect(normalizeRecentIds([])).toEqual([]);
    expect(normalizeRecentIds(['', 'a', 'a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'b', 'c', 'd']);
  });
});

// Регрессия на ключ хранилища из TASKS: six-cities-recent.
describe('useRecentlyViewed - storage key', () => {
  it('writes exactly the six-cities-recent key', () => {
    expect(RECENT_VIEWED_STORAGE_KEY).toBe('six-cities-recent');

    const {result} = renderRecent();

    viewHook({result}, 'A');

    expect(window.localStorage.getItem('six-cities-recent')).toBe(JSON.stringify(['A']));
  });
});
