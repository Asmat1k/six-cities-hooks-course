import {LEGACY_STORAGE_PREFIX, STORAGE_PREFIX} from '@/shared/config/variant/variant';

const STORAGE_CHANGE_EVENT = 'six-cities-storage-change';

function getLegacyStorageKey(key: string): string | null {
  const newPrefix = `${STORAGE_PREFIX}-`;

  if (!key.startsWith(newPrefix)) {
    return null;
  }

  return `${LEGACY_STORAGE_PREFIX}${key.slice(STORAGE_PREFIX.length)}`;
}

function copyLegacyToKey(legacyKey: string, key: string, legacyValue: string): boolean {
  try {
    window.localStorage.setItem(key, legacyValue);
  } catch {
    return false;
  }

  try {
    if (window.localStorage.getItem(key) !== legacyValue) {
      return false;
    }
  } catch {
    return false;
  }

  try {
    window.localStorage.removeItem(legacyKey);
  } catch {
    void 0;
  }

  return true;
}

export function migrateLegacyStorageKey(
  key: string,
  isValid?: (raw: string | null) => boolean,
): void {
  const legacyKey = getLegacyStorageKey(key);

  if (legacyKey === null) {
    return;
  }

  try {
    const legacyValue = window.localStorage.getItem(legacyKey);

    if (legacyValue === null) {
      return;
    }

    const currentValue = window.localStorage.getItem(key);

    if (currentValue === null) {
      copyLegacyToKey(legacyKey, key, legacyValue);
      return;
    }

    const isNewValid = isValid === undefined ? true : isValid(currentValue);

    if (!isNewValid && isValid?.(legacyValue) === true) {
      copyLegacyToKey(legacyKey, key, legacyValue);
      return;
    }

    window.localStorage.removeItem(legacyKey);
  } catch {
    void 0;
  }
}

export function readStorageItem(
  key: string,
  isValid?: (raw: string | null) => boolean,
): string | null {
  try {
    const currentValue = window.localStorage.getItem(key);

    if (currentValue !== null && (isValid === undefined || isValid(currentValue))) {
      return currentValue;
    }

    const legacyKey = getLegacyStorageKey(key);

    if (legacyKey !== null) {
      const legacyValue = window.localStorage.getItem(legacyKey);

      if (legacyValue !== null && (isValid === undefined || isValid(legacyValue))) {
        return legacyValue;
      }
    }

    return currentValue;
  } catch {
    return null;
  }
}

function removeLegacyKey(key: string): void {
  const legacyKey = getLegacyStorageKey(key);

  if (legacyKey === null) {
    return;
  }

  try {
    window.localStorage.removeItem(legacyKey);
  } catch {
    void 0;
  }
}

export function notifyStorageKey(key: string): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.dispatchEvent(new CustomEvent<string>(STORAGE_CHANGE_EVENT, {detail: key}));
}

export function writeStorageItem(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }

  removeLegacyKey(key);
  notifyStorageKey(key);

  return true;
}

export function removeStorageItem(key: string): boolean {
  try {
    window.localStorage.removeItem(key);
  } catch {
    return false;
  }

  removeLegacyKey(key);
  notifyStorageKey(key);

  return true;
}

export function subscribeStorageKey(key: string, onStoreChange: () => void): () => void {
  const legacyKey = getLegacyStorageKey(key);

  function handleStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== key && event.key !== legacyKey) {
      return;
    }

    onStoreChange();
  }

  function handleLocalChange(event: Event) {
    if (!(event instanceof CustomEvent) || event.detail !== key) {
      return;
    }

    onStoreChange();
  }

  window.addEventListener('storage', handleStorage);
  window.addEventListener(STORAGE_CHANGE_EVENT, handleLocalChange);

  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(STORAGE_CHANGE_EVENT, handleLocalChange);
  };
}
