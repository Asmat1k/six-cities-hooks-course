import '@testing-library/jest-dom/vitest';
import {cleanup} from '@testing-library/react';
import {afterEach} from 'vitest';

if (typeof window.scrollTo === 'function') {
  window.scrollTo = () => undefined;
}

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList => {
    const listeners = new Set<EventListener>();

    const legacyListeners = {
      addListener: (listener: EventListener) => {
        listeners.add(listener);
      },
      removeListener: (listener: EventListener) => {
        listeners.delete(listener);
      },
    };

    const baseList = {
      matches: false,
      media: query,
      onchange: null,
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

    return {...baseList, ...legacyListeners};
  };
}

afterEach(() => {
  cleanup();
});
