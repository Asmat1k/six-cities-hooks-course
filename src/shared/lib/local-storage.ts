import {LEGACY_STORAGE_PREFIX, STORAGE_PREFIX} from '@/shared/config/variant';

// Работа с localStorage для usePersistentState (H6): миграция старых
// ключей sc-charlie-* в six-cities-* и уведомления об изменениях.
//
// Чтение (readStorageItem) ЧИСТОЕ: оно ничего не пишет в хранилище и
// безопасно во время рендера/в getSnapshot. Если нового ключа нет или он
// не проходит validate, а старый sc-charlie-* валиден, чтение возвращает
// значение старого ключа - форма показывает сохранённый черновик даже
// тогда, когда запись в хранилище недоступна (квота, приватный режим).
//
// Перенос (migrateLegacyStorageKey) выполняется отдельно, после commit
// (эффект хука): сырое значение копируется в новый ключ, старый удаляется
// только после успешной записи. Ошибка записи оставляет старый ключ на
// месте. Если новый ключ уже есть и валиден, он приоритетнее; если новый
// ключ битый, а старый валиден - переносится старый черновик.
//
// change-событие нужно для синхронизации нескольких экземпляров хука в
// одной вкладке: браузерное storage приходит только в другие вкладки.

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

  // Запись могла молча не удаться: тогда старый ключ не трогаем.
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
    // Новый ключ уже сохранён - старый можно попробовать удалить позже.
  }

  return true;
}

// Перенос старого ключа в новый. Вызывается из эффекта после commit, а не
// во время рендера: рендер и getSnapshot не должны иметь побочных эффектов.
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
    // Хранилище недоступно - работаем без миграции, приложение не падает.
  }
}

// Чистое чтение ключа с fallback на валидный legacy-ключ. Ничего не пишет.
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
    // Нечего удалять или хранилище недоступно.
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

// Подписка на изменения ключа: браузерное storage (другая вкладка) и
// same-tab событие после записи/удаления в этой вкладке. Возвращает
// функцию отписки - React вызывает её при размонтировании и при скрытии
// дерева (<Activity mode="hidden">).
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
