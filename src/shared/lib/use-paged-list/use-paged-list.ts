import {useCallback, useEffect, useState} from 'react';

export interface UsePagedListOptions {
  resetKey: string;
  initialPortions?: number;
}

export interface UsePagedListResult<T> {
  visibleItems: readonly T[];
  hasMore: boolean;
  portionsCount: number;
  observeSentinel: (element: HTMLElement | null) => void;
}

const SENTINEL_ROOT_MARGIN = '400px';

interface PortionsState {
  resetKey: string;
  count: number;
}

export function usePagedList<T>(
  items: readonly T[],
  pageSize: number,
  options: UsePagedListOptions,
): UsePagedListResult<T> {
  const [portionsState, setPortionsState] = useState<PortionsState>(() => ({
    resetKey: options.resetKey,
    count: Math.max(1, options.initialPortions ?? 1),
  }));
  const [sentinelElement, setSentinelElement] = useState<HTMLElement | null>(null);

  if (portionsState.resetKey !== options.resetKey) {
    setPortionsState({resetKey: options.resetKey, count: 1});
  }

  const totalPortions = Math.max(1, Math.ceil(items.length / pageSize));
  const portionsCount = Math.min(portionsState.count, totalPortions);
  const visibleItems = items.slice(0, portionsCount * pageSize);
  const hasMore = portionsCount < totalPortions;

  useEffect(() => {
    if (sentinelElement === null || !hasMore) {
      return undefined;
    }

    if (typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    let observerActive = true;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!observerActive) {
          return;
        }

        const isIntersecting = entries.some((entry) => entry.isIntersecting);

        if (!isIntersecting) {
          return;
        }

        setPortionsState((current) => ({
          ...current,
          count: Math.min(current.count + 1, Math.max(1, Math.ceil(items.length / pageSize))),
        }));
      },
      {rootMargin: SENTINEL_ROOT_MARGIN},
    );

    observer.observe(sentinelElement);

    return () => {
      observerActive = false;
      observer.disconnect();
    };
  }, [sentinelElement, hasMore, items, pageSize]);

  const observeSentinel = useCallback((element: HTMLElement | null) => {
    setSentinelElement(element);
  }, []);

  return {visibleItems, hasMore, portionsCount, observeSentinel};
}
