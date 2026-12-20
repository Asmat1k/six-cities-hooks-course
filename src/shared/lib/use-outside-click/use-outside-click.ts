import {useEffect, useEffectEvent, type RefObject} from 'react';

export type OutsideClickHandler = (event: MouseEvent) => void;

export function useOutsideClick(
  ref: RefObject<HTMLElement | null>,
  handler: OutsideClickHandler,
  isActive: boolean,
): void {
  const onOutsideClick = useEffectEvent(handler);

  useEffect(() => {
    if (!isActive) {
      return undefined;
    }

    function handlePointerDown(event: MouseEvent) {
      const element = ref.current;

      if (element === null) {
        return;
      }

      if (event.target instanceof Node && !element.contains(event.target)) {
        onOutsideClick(event);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [isActive, ref]);
}
