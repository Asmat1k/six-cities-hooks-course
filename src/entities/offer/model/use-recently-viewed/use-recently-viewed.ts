import {useCallback, useEffect, useMemo} from 'react';
import {usePersistentState} from '@/shared/lib/use-persistent-state/use-persistent-state';
import {RECENT_VIEWED_LIMIT, STORAGE_PREFIX} from '@/shared/config/variant/variant';

export const RECENT_VIEWED_STORAGE_KEY = `${STORAGE_PREFIX}-recent`;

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

  useEffect(() => {
    const isNormalized =
      storedIds.length === recentIds.length &&
      recentIds.every((id, index) => storedIds[index] === id);

    if (!isNormalized) {
      setStoredIds(recentIds);
    }
  }, [storedIds, recentIds, setStoredIds]);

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
