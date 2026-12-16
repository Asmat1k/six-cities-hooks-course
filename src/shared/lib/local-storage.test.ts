import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {
  migrateLegacyStorageKey,
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from './local-storage';
import {LEGACY_STORAGE_PREFIX, STORAGE_PREFIX} from '@/shared/config/variant';

// Регрессия модуля миграции H6/H8 (shared/lib/local-storage.ts). Ключи
// строятся из констант, чтобы пережить смену префикса: новый ключ -
// six-cities-*, legacy - sc-charlie-*.

const NEW_KEY = `${STORAGE_PREFIX}-draft-1`;
const LEGACY_KEY = `${LEGACY_STORAGE_PREFIX}-draft-1`;
const LEGACY_VALUE = JSON.stringify({rating: 5, text: 'Perfect stay'});

function isValidDraft(raw: string | null): boolean {
  if (raw === null) {
    return false;
  }

  try {
    const value: unknown = JSON.parse(raw);

    return typeof value === 'object' && value !== null && 'rating' in value && 'text' in value;
  } catch {
    return false;
  }
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('local-storage legacy migration', () => {
  it('readStorageItem falls back to a valid legacy key and writes nothing', () => {
    window.localStorage.setItem(LEGACY_KEY, LEGACY_VALUE);

    expect(readStorageItem(NEW_KEY, isValidDraft)).toBe(LEGACY_VALUE);
    // Чистое чтение: не создаёт новый ключ и не трогает legacy.
    expect(window.localStorage.getItem(NEW_KEY)).toBeNull();
    expect(window.localStorage.getItem(LEGACY_KEY)).toBe(LEGACY_VALUE);
  });

  it('readStorageItem prefers the valid canonical new key', () => {
    const canonical = JSON.stringify({rating: 2, text: 'canonical'});
    window.localStorage.setItem(NEW_KEY, canonical);
    window.localStorage.setItem(LEGACY_KEY, LEGACY_VALUE);

    expect(readStorageItem(NEW_KEY, isValidDraft)).toBe(canonical);
  });

  it('readStorageItem yields a broken new key to a valid legacy', () => {
    window.localStorage.setItem(NEW_KEY, '{oops');
    window.localStorage.setItem(LEGACY_KEY, LEGACY_VALUE);

    expect(readStorageItem(NEW_KEY, isValidDraft)).toBe(LEGACY_VALUE);
  });

  it('migrateLegacyStorageKey copies legacy to the new key and removes legacy', () => {
    window.localStorage.setItem(LEGACY_KEY, LEGACY_VALUE);

    migrateLegacyStorageKey(NEW_KEY, isValidDraft);

    expect(window.localStorage.getItem(NEW_KEY)).toBe(LEGACY_VALUE);
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('migrateLegacyStorageKey keeps a valid new key and drops the legacy one', () => {
    const canonical = JSON.stringify({rating: 2, text: 'canonical'});
    window.localStorage.setItem(NEW_KEY, canonical);
    window.localStorage.setItem(LEGACY_KEY, LEGACY_VALUE);

    migrateLegacyStorageKey(NEW_KEY, isValidDraft);

    expect(window.localStorage.getItem(NEW_KEY)).toBe(canonical);
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('migrateLegacyStorageKey migrates a broken new key when legacy is valid', () => {
    window.localStorage.setItem(NEW_KEY, '{oops');
    window.localStorage.setItem(LEGACY_KEY, LEGACY_VALUE);

    migrateLegacyStorageKey(NEW_KEY, isValidDraft);

    expect(window.localStorage.getItem(NEW_KEY)).toBe(LEGACY_VALUE);
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('writeStorageItem writes the new key and clears the legacy one', () => {
    window.localStorage.setItem(LEGACY_KEY, LEGACY_VALUE);

    writeStorageItem(NEW_KEY, {rating: 4, text: 'typed'});

    expect(window.localStorage.getItem(NEW_KEY)).toBe(JSON.stringify({rating: 4, text: 'typed'}));
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('removeStorageItem clears both the new and the legacy key', () => {
    window.localStorage.setItem(NEW_KEY, LEGACY_VALUE);
    window.localStorage.setItem(LEGACY_KEY, LEGACY_VALUE);

    removeStorageItem(NEW_KEY);

    expect(window.localStorage.getItem(NEW_KEY)).toBeNull();
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });
});
