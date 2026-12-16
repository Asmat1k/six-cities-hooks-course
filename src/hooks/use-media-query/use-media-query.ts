import {useCallback, useSyncExternalStore} from 'react';

const SERVER_SNAPSHOT = false;

export function useMediaQuery(query: string): boolean {
  const getSnapshot = useCallback(() => window.matchMedia(query).matches, [query]);

  const subscribe = useCallback(
    (handleChange: () => void) => {
      const mediaQueryList = window.matchMedia(query);
      mediaQueryList.addEventListener('change', handleChange);
      return () => {
        mediaQueryList.removeEventListener('change', handleChange);
      };
    },
    [query],
  );

  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_SNAPSHOT);
}
