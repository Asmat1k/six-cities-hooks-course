import {useLayoutEffect, useRef} from 'react';

// H7. `useScrollRestoration(snapshot, isContentReady)` - возврат «назад»
// на ту же позицию. Снимок записи истории (число порций + прокрутка)
// выбирает и валидирует вызывающий слой (маршрут главной): по ключу
// записи, сверив сортировку и поиск с адресом. Хук применяет прокрутку
// один раз - в useLayoutEffect, КОГДА СПИСОК ГОТОВ, а не сразу при
// переходе: у короткой страницы браузер обрезал бы позицию, и после
// подгрузки порций место оказалось бы другим.
//
// Записи без снимка («впервые открытая главная») не восстанавливают
// ничего - список стартует с первой порции.

export interface ScrollRestorationSnapshot {
  // Число порций на момент ухода со страницы.
  portionsCount: number;
  // Позиция прокрутки окна.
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
