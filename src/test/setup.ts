import '@testing-library/jest-dom/vitest';
import {cleanup} from '@testing-library/react';
import {afterEach} from 'vitest';

if (typeof window.scrollTo === 'function') {
  window.scrollTo = () => undefined;
}

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList => {
    const listeners = new Set<EventListener>();

    return {
      matches: false,
      media: query,
      onchange: null,
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      addListener: (listener: EventListener) => {
        listeners.add(listener);
      },
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      removeListener: (listener: EventListener) => {
        listeners.delete(listener);
      },
      addEventListener: (type: string, listener: EventListener) => {
        if (type === 'change') {
          listeners.add(listener);
        }
      },
      removeEventListener: (type: string, listener: EventListener) => {
        if (type === 'change') {
          listeners.delete(listener);
        }
      },
      dispatchEvent: () => false,
    };
  };
}

afterEach(() => {
  cleanup();
});
