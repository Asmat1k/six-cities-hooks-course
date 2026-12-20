import {useEffect, useEffectEvent} from 'react';

export type KeydownHandler = (event: KeyboardEvent) => void;

export function useKeydown(key: string, handler: KeydownHandler, isActive: boolean): void {
  const onKeyDown = useEffectEvent(handler);

  useEffect(() => {
    if (!isActive) {
      return undefined;
    }

    function handleKeydown(event: KeyboardEvent) {
      if (event.key === key) {
        onKeyDown(event);
      }
    }

    document.addEventListener('keydown', handleKeydown);
    return () => {
      document.removeEventListener('keydown', handleKeydown);
    };
  }, [key, isActive]);
}
