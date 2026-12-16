import {useCallback, useEffect, useMemo} from 'react';
import {usePersistentState} from '@/hooks/use-persistent-state/use-persistent-state';
import {RECENT_VIEWED_LIMIT, STORAGE_PREFIX} from '@/shared/config/variant';

// H10. `useRecentlyViewed()` - недавно просмотренные предложения на главной.
// Композиция хуков: хранилище и миграцию старого ключа sc-charlie-recent
// даёт usePersistentState (H6), а хук добавляет к нему предметную логику -
// список ID предложений, новые сверху, без дублей, не длиннее recentCount
// (4), ключ six-cities-recent. Хранятся только ID: карточки собираются по
// полному каталогу, поэтому история переживает перезагрузку и смену города.
//
// Граничные случаи:
//   - битый JSON или данные не той формы -> пустая история;
//   - длинная или с дублями история (в том числе из старого ключа)
//     нормализуется при чтении, порядок первых вхождений сохраняется;
//   - addRecentlyViewed стабилен и читает актуальный список через ref, так что
//     повторный показ того же предложения не плодит дубли, а поднимает его
//     наверх; пустой id игнорируется;
//   - два экземпляра хука в одной вкладке синхронизируются событиями
//     usePersistentState.

export const RECENT_VIEWED_STORAGE_KEY = `${STORAGE_PREFIX}-recent`;

// Стабильная ссылка для initialValue usePersistentState: новый [] на каждом
// рендере менял бы setStoredIds и пересоздавал addRecentlyViewed.
const EMPTY_RECENT_IDS: string[] = [];

function isRecentIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item): item is string => typeof item === 'string');
}

export function normalizeRecentIds(ids: readonly string[]): string[] {
  const result: string[] = [];

  for (const id of ids) {
    if (id === '' || result.includes(id)) {
      continue;
    }

    result.push(id);

    if (result.length >= RECENT_VIEWED_LIMIT) {
      break;
    }
  }

  return result;
}

export interface UseRecentlyViewedResult {
  recentIds: string[];
  addRecentlyViewed: (offerId: string) => void;
}

export function useRecentlyViewed(): UseRecentlyViewedResult {
  const [storedIds, setStoredIds] = usePersistentState<string[]>(
    RECENT_VIEWED_STORAGE_KEY,
    EMPTY_RECENT_IDS,
    isRecentIds,
  );
  const recentIds = useMemo(() => normalizeRecentIds(storedIds), [storedIds]);

  // Длинная или с дублями история (например, из старого ключа) после
  // миграции сразу приводится к контракту хранилища: уникальные ID, не
  // больше лимита, порядок первых вхождений сохранён.
  useEffect(() => {
    const isNormalized =
      storedIds.length === recentIds.length &&
      recentIds.every((id, index) => storedIds[index] === id);

    if (!isNormalized) {
      setStoredIds(recentIds);
    }
  }, [storedIds, recentIds, setStoredIds]);

  // Функциональное обновление читает актуальное значение из хранилища:
  // несколько вызовов в одном тике (A, затем B) дают [B, A], а не теряют
  // первый ID из-за не обновлённого после коммита замыкания.
  const addRecentlyViewed = useCallback(
    (offerId: string) => {
      if (offerId === '') {
        return;
      }

      setStoredIds((current) => normalizeRecentIds([offerId, ...current]));
    },
    [setStoredIds],
  );

  return {recentIds, addRecentlyViewed};
}
