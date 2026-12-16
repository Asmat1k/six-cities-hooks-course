import {useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {
  migrateLegacyStorageKey,
  readStorageItem,
  removeStorageItem,
  subscribeStorageKey,
  writeStorageItem,
} from '@/shared/lib/local-storage';

// H6. `usePersistentState<T>(key, initialValue, validate)` - «useState,
// переживающий перезагрузку»: значение лежит в localStorage под ключом
// `key`, а чтение проходит проверку `validate` - функцию-предикату
// `(value: unknown) => value is T`.
//
// Граничные случаи:
//   - битый JSON или данные не той формы -> initialValue, без падения;
//   - ошибка записи (переполненное хранилище, приватный режим) не роняет
//     приложение - состояние в памяти всё равно меняется;
//   - смена `key` (другой offerId) не утаскивает чужой черновик: значение
//     вычисляется по актуальному ключу, и старое значение не записывается
//     под новым ключом;
//   - старые ключи sc-charlie-* мигрируют в six-cities-* при чтении
//     (черновик сохраняется, новый ключ приоритетнее);
//   - событие `storage` подхватывает изменения из другой вкладки, а
//     same-tab событие - изменения другого экземпляра хука в этой вкладке;
//     вкладка, которая сама записала значение, storage не получает, поэтому
//     запись дополнительно уведомляет подписчиков своего ключа.
//
// Возвращает тройку [value, setValue, remove]: setValue кладёт новое
// значение и в память, и в localStorage, remove стирает ключ (и старый
// legacy-ключ) и возвращает initialValue - это нужно форме отзыва (H8),
// где после успешной отправки черновик должен исчезнуть.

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

export function usePersistentState<T>(
  key: string,
  initialValue: T,
  validate: (value: unknown) => value is T,
): [T, SetPersistentValue<T>, RemovePersistentValue] {
  // Внешний источник (localStorage + уведомления вкладок) читается через
  // useSyncExternalStore: при смене key, повторной подписке после скрытия
  // дерева и событиях storage значение всегда берётся свежим.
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

  // Перенос старого ключа sc-charlie-* в six-cities-* - после commit, не
  // во время рендера. Если запись не удалась (квота), значение уже взято
  // из legacy-ключа чистым чтением; старый ключ остаётся на месте.
  useEffect(() => {
    migrateLegacyStorageKey(key, (storedRaw) => parseValidStoredValue(storedRaw, validate) !== null);
  }, [key, validate]);

  // Запасное значение в памяти: нужно, только если запись в localStorage
  // не удалась (квота, приватный режим). Сбрасывается при успешной записи
  // или смене ключа (чужой ключ не читается).
  const [memoryValue, setMemoryValue] = useState<MemoryValue<T> | null>(null);
  const value = memoryValue !== null && memoryValue.key === key ? memoryValue.value : storedValue;

  // Актуальное значение для функциональных обновлений: пока запись в
  // localStorage удаётся, источник - синхронное хранилище (несколько
  // экземпляров хука видят запись сразу); после неудачной записи (квота,
  // приватный режим) приоритет у запасного значения в памяти, иначе
  // повторные вызовы читали бы устаревший старый ключ из хранилища.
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

      const resolvedValue =
        typeof nextValue === 'function'
          ? (nextValue as (current: T) => T)(currentValue)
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
