import {act, renderHook} from '@testing-library/react';
import {createElement} from 'react';
import type {ReactNode} from 'react';
import {StrictMode} from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {usePersistentState} from './use-persistent-state';
import {LEGACY_STORAGE_PREFIX, STORAGE_PREFIX} from '@/shared/config/variant';

// Тесты H6: восстановление из localStorage, запись, битый JSON, данные не
// той формы (validate), ошибка setItem, синхронизация через событие storage
// и смена ключа без «утаскивания» чужого черновика.

interface Draft {
  rating: number;
  text: string;
}

const EMPTY_DRAFT: Draft = {rating: 0, text: ''};

function isDraft(value: unknown): value is Draft {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  if (!('rating' in value) || !('text' in value)) {
    return false;
  }

  return typeof value.rating === 'number' && typeof value.text === 'string';
}

const KEY_A = 'sc-test-draft-a';
const KEY_B = 'sc-test-draft-b';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('usePersistentState', () => {
  it('returns initialValue when storage is empty', () => {
    const {result} = renderHook(() => usePersistentState<Draft>(KEY_A, EMPTY_DRAFT, isDraft));

    expect(result.current[0]).toEqual(EMPTY_DRAFT);
  });

  it('restores a valid stored value on first render', () => {
    window.localStorage.setItem(KEY_A, JSON.stringify({rating: 4, text: 'Nice place'}));

    const {result} = renderHook(() => usePersistentState<Draft>(KEY_A, EMPTY_DRAFT, isDraft));

    expect(result.current[0]).toEqual({rating: 4, text: 'Nice place'});
  });

  it('falls back to initialValue on broken JSON', () => {
    window.localStorage.setItem(KEY_A, '{oops');

    const {result} = renderHook(() => usePersistentState<Draft>(KEY_A, EMPTY_DRAFT, isDraft));

    expect(result.current[0]).toEqual(EMPTY_DRAFT);
  });

  it('falls back to initialValue when data has the wrong shape', () => {
    window.localStorage.setItem(KEY_A, JSON.stringify({rating: 'four', text: 42}));
    window.localStorage.setItem(KEY_B, JSON.stringify({rating: 999, text: 'stray draft'}));

    const {result} = renderHook(() => usePersistentState<Draft>(KEY_A, EMPTY_DRAFT, isDraft));

    expect(result.current[0]).toEqual(EMPTY_DRAFT);
  });

  it('writes the value to storage on setValue', () => {
    const {result} = renderHook(() => usePersistentState<Draft>(KEY_A, EMPTY_DRAFT, isDraft));

    act(() => {
      result.current[1]({rating: 5, text: 'Perfect stay'});
    });

    expect(result.current[0]).toEqual({rating: 5, text: 'Perfect stay'});
    expect(window.localStorage.getItem(KEY_A)).toBe(JSON.stringify({rating: 5, text: 'Perfect stay'}));
  });

  it('survives a setItem failure (quota or private mode)', () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    const {result} = renderHook(() => usePersistentState<Draft>(KEY_A, EMPTY_DRAFT, isDraft));

    let thrownError: unknown;
    act(() => {
      try {
        result.current[1]({rating: 3, text: 'still typing'});
      } catch (error) {
        thrownError = error;
      }
    });

    expect(thrownError).toBeUndefined();
    expect(result.current[0]).toEqual({rating: 3, text: 'still typing'});
    expect(setItemSpy).toHaveBeenCalled();
  });

  it('picks up changes from another tab via the storage event', () => {
    const {result} = renderHook(() => usePersistentState<Draft>(KEY_A, EMPTY_DRAFT, isDraft));

    // В реальном браузере вторая вкладка сначала записывает значение, и
    // только потом событие доезжает до первой.
    act(() => {
      window.localStorage.setItem(KEY_A, JSON.stringify({rating: 2, text: 'from the other tab'}));
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: KEY_A,
          newValue: JSON.stringify({rating: 2, text: 'from the other tab'}),
        }),
      );
    });

    expect(result.current[0]).toEqual({rating: 2, text: 'from the other tab'});
  });

  it('ignores storage events for other keys', () => {
    window.localStorage.setItem(KEY_B, JSON.stringify({rating: 1, text: 'other key'}));
    const {result} = renderHook(() => usePersistentState<Draft>(KEY_A, EMPTY_DRAFT, isDraft));

    act(() => {
      window.localStorage.setItem(KEY_B, JSON.stringify({rating: 1, text: 'changed'}));
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: KEY_B,
          newValue: JSON.stringify({rating: 1, text: 'changed'}),
        }),
      );
    });

    expect(result.current[0]).toEqual(EMPTY_DRAFT);
  });

  it('removes the key and resets to initialValue on remove', () => {
    window.localStorage.setItem(KEY_A, JSON.stringify({rating: 4, text: 'draft'}));
    const {result} = renderHook(() => usePersistentState<Draft>(KEY_A, EMPTY_DRAFT, isDraft));

    act(() => {
      result.current[2]();
    });

    expect(result.current[0]).toEqual(EMPTY_DRAFT);
    expect(window.localStorage.getItem(KEY_A)).toBeNull();
  });

  it('re-reads the new key on key change without leaking the old draft', () => {
    window.localStorage.setItem(KEY_A, JSON.stringify({rating: 4, text: 'draft of offer A'}));
    window.localStorage.setItem(KEY_B, JSON.stringify({rating: 2, text: 'draft of offer B'}));

    const {result, rerender} = renderHook(
      ({key}) => usePersistentState<Draft>(key, EMPTY_DRAFT, isDraft),
      {initialProps: {key: KEY_A}},
    );
    expect(result.current[0]).toEqual({rating: 4, text: 'draft of offer A'});

    rerender({key: KEY_B});
    expect(result.current[0]).toEqual({rating: 2, text: 'draft of offer B'});

    // Чужой черновик не переехал на новый ключ и не затёр свой.
    expect(window.localStorage.getItem(KEY_A)).toBe(
      JSON.stringify({rating: 4, text: 'draft of offer A'}),
    );
    expect(window.localStorage.getItem(KEY_B)).toBe(
      JSON.stringify({rating: 2, text: 'draft of offer B'}),
    );
  });

  it('writes the value under the current key after a key change', () => {
    const {result, rerender} = renderHook(
      ({key}) => usePersistentState<Draft>(key, EMPTY_DRAFT, isDraft),
      {initialProps: {key: KEY_A}},
    );

    rerender({key: KEY_B});

    act(() => {
      result.current[1]({rating: 5, text: 'written for B'});
    });

    expect(window.localStorage.getItem(KEY_B)).toBe(
      JSON.stringify({rating: 5, text: 'written for B'}),
    );
    expect(window.localStorage.getItem(KEY_A)).toBeNull();
  });
});

// H6/H8 миграция: старые ключи sc-charlie-* переносятся в six-cities-*.
// Чтение - чистое (getSnapshot не пишет), перенос - в useEffect после commit.
// При регрессии, найденной ревьюером (#24), миграция писала в хранилище
// во время рендера и при переполненной квоте валидный legacy-черновик
// терялся: форма показывала пустоту. Ниже - регрессия на этот случай.
describe('usePersistentState - legacy sc-charlie migration (H6/H8)', () => {
  const NEW_KEY = `${STORAGE_PREFIX}-draft-m`;
  const LEGACY_KEY = `${LEGACY_STORAGE_PREFIX}-draft-m`;
  const LEGACY_DRAFT = JSON.stringify({rating: 5, text: 'Perfect stay'});

  function StrictModeWrapper({children}: {children: ReactNode}) {
    return createElement(StrictMode, null, children);
  }

  it('restores a legacy draft after commit into the new key and clears legacy', () => {
    window.localStorage.setItem(LEGACY_KEY, LEGACY_DRAFT);

    const {result} = renderHook(
      () => usePersistentState<Draft>(NEW_KEY, EMPTY_DRAFT, isDraft),
      {wrapper: StrictModeWrapper},
    );

    expect(result.current[0]).toEqual({rating: 5, text: 'Perfect stay'});
    expect(window.localStorage.getItem(NEW_KEY)).toBe(LEGACY_DRAFT);
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('prefers a valid canonical new key over a legacy draft', () => {
    window.localStorage.setItem(NEW_KEY, JSON.stringify({rating: 2, text: 'canonical'}));
    window.localStorage.setItem(LEGACY_KEY, LEGACY_DRAFT);

    const {result} = renderHook(
      () => usePersistentState<Draft>(NEW_KEY, EMPTY_DRAFT, isDraft),
      {wrapper: StrictModeWrapper},
    );

    expect(result.current[0]).toEqual({rating: 2, text: 'canonical'});
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('keeps the legacy draft visible and intact under StrictMode when setItem throws', () => {
    window.localStorage.setItem(LEGACY_KEY, LEGACY_DRAFT);

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('exceeded', 'QuotaExceededError');
    });

    const {result} = renderHook(
      () => usePersistentState<Draft>(NEW_KEY, EMPTY_DRAFT, isDraft),
      {wrapper: StrictModeWrapper},
    );

    // Чистое чтение отдаёт валидный legacy-ключ: форма показывает черновик,
    // даже когда запись миграции невозможна (квота).
    expect(result.current[0]).toEqual({rating: 5, text: 'Perfect stay'});

    setItemSpy.mockRestore();

    // Неудачный перенос не стирает legacy и не создаёт частичный новый ключ.
    expect(window.localStorage.getItem(LEGACY_KEY)).toBe(LEGACY_DRAFT);
    expect(window.localStorage.getItem(NEW_KEY)).toBeNull();
  });
});
