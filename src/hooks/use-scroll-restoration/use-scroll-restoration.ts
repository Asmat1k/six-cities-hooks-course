import {useLayoutEffect, useRef} from 'react';

export interface ScrollRestorationSnapshot {
  portionsCount: number;
  scrollY: number;
}

export function useScrollRestoration(
  snapshot: ScrollRestorationSnapshot | null,
  isContentReady: boolean,
): void {
  const appliedRef = useRef(false);

  useLayoutEffect(() => {
    if (snapshot === null || !isContentReady || appliedRef.current) {
      return;
    }

    appliedRef.current = true;
    window.scrollTo(0, snapshot.scrollY);
  }, [snapshot, isContentReady]);
}
