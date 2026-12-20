import {useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {
  migrateLegacyStorageKey,
  readStorageItem,
  removeStorageItem,
  subscribeStorageKey,
  writeStorageItem,
} from '@/shared/lib/local-storage/local-storage';

interface MemoryValue<T> {
  key: string;
  value: T;
}

function parseValidStoredValue<T>(
  raw: string | null,
  validate: (value: unknown) => value is T,
): {value: T} | null {
  if (raw === null) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    return validate(parsed) ? {value: parsed} : null;
  } catch {
    return null;
  }
}

function parseStoredValue<T>(
  raw: string | null,
  initialValue: T,
  validate: (value: unknown) => value is T,
): T {
  const parsed = parseValidStoredValue(raw, validate);

  return parsed !== null ? parsed.value : initialValue;
}

export type SetPersistentValue<T> = (value: T | ((current: T) => T)) => void;
export type RemovePersistentValue = () => void;

function isValueUpdater<T>(value: T | ((current: T) => T)): value is (current: T) => T {
  return typeof value === 'function';
}

export function usePersistentState<T>(
  key: string,
  initialValue: T,
  validate: (value: unknown) => value is T,
): [T, SetPersistentValue<T>, RemovePersistentValue] {
  const subscribe = useCallback(
    (onStoreChange: () => void) => subscribeStorageKey(key, onStoreChange),
    [key],
  );
  const getSnapshot = useCallback(
    () => readStorageItem(key, (storedRaw) => parseValidStoredValue(storedRaw, validate) !== null),
    [key, validate],
  );
  const raw = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const storedValue = useMemo(
    () => parseStoredValue(raw, initialValue, validate),
    [raw, initialValue, validate],
  );

  useEffect(() => {
    migrateLegacyStorageKey(key, (storedRaw) => parseValidStoredValue(storedRaw, validate) !== null);
  }, [key, validate]);

  const [memoryValue, setMemoryValue] = useState<MemoryValue<T> | null>(null);
  const value = memoryValue !== null && memoryValue.key === key ? memoryValue.value : storedValue;

  const valueRef = useRef(value);
  const memoryKeyRef = useRef<string | null>(memoryValue?.key ?? null);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const setPersistedValue = useCallback<SetPersistentValue<T>>(
    (nextValue) => {
      let currentValue: T;

      if (memoryKeyRef.current === key) {
        currentValue = valueRef.current;
      } else {
        const storedRaw = readStorageItem(
          key,
          (storedRawCandidate) => parseValidStoredValue(storedRawCandidate, validate) !== null,
        );

        currentValue =
          parseValidStoredValue(storedRaw, validate) !== null
            ? parseStoredValue(storedRaw, initialValue, validate)
            : valueRef.current;
      }

      const resolvedValue = isValueUpdater(nextValue)
        ? nextValue(currentValue)
        : nextValue;

      valueRef.current = resolvedValue;

      if (writeStorageItem(key, resolvedValue)) {
        memoryKeyRef.current = null;
        setMemoryValue(null);
      } else {
        memoryKeyRef.current = key;
        setMemoryValue({key, value: resolvedValue});
      }
    },
    [key, initialValue, validate],
  );

  const removeValue = useCallback<RemovePersistentValue>(() => {
    valueRef.current = initialValue;

    if (removeStorageItem(key)) {
      memoryKeyRef.current = null;
      setMemoryValue(null);
    } else {
      memoryKeyRef.current = key;
      setMemoryValue({key, value: initialValue});
    }
  }, [key, initialValue]);

  return [value, setPersistedValue, removeValue];
}
