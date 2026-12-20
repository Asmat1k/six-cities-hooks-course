import {useEffect, useState} from 'react';

export interface DebouncedCallback<A extends unknown[]> {
  (...args: A): void;
  cancel: () => void;
  flush: () => void;
}

interface ManagedDebouncedCallback<A extends unknown[]> extends DebouncedCallback<A> {
  updateCallback: (callback: (...args: A) => void, delay: number) => void;
}

function createDebouncedCallback<A extends unknown[]>(): ManagedDebouncedCallback<A> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingArgs: A | null = null;
  let latestCallback: ((...args: A) => void) | null = null;
  let latestDelay = 0;

  const debounced: ManagedDebouncedCallback<A> = (...args: A) => {
    pendingArgs = args;

    if (timer !== null) {
      clearTimeout(timer);
    }

    timer = setTimeout(() => {
      timer = null;
      const latestArgs = pendingArgs;
      const callback = latestCallback;

      if (latestArgs === null || callback === null) {
        return;
      }

      pendingArgs = null;
      callback(...latestArgs);
    }, latestDelay);
  };

  debounced.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }

    pendingArgs = null;
  };

  debounced.flush = () => {
    const latestArgs = pendingArgs;
    const callback = latestCallback;

    if (timer === null || latestArgs === null || callback === null) {
      return;
    }

    debounced.cancel();
    callback(...latestArgs);
  };

  debounced.updateCallback = (callback: (...args: A) => void, delay: number) => {
    latestCallback = callback;
    latestDelay = delay;
  };

  return debounced;
}

export function useDebouncedCallback<A extends unknown[]>(
  callback: (...args: A) => void,
  delay: number,
): DebouncedCallback<A> {
  const [debounced] = useState(() => createDebouncedCallback<A>());

  useEffect(() => {
    debounced.updateCallback(callback, delay);
  });

  useEffect(() => {
    const cancelPending = debounced.cancel;
    return () => {
      cancelPending();
    };
  }, [debounced]);

  return debounced;
}
