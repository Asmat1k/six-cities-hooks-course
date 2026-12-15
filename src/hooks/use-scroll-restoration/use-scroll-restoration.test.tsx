import {renderHook} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {useScrollRestoration} from './use-scroll-restoration';

// Тесты H7 (TASKS.md, этап 9): прокрутка применяется ОДИН раз и только
// когда список готов. jsdom не прокручивает окно - тест следит за
// вызовами window.scrollTo (setup уже замещает его no-op, шпион пишет
// аргументы).

describe('useScrollRestoration', () => {
  let scrollToSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  afterEach(() => {
    scrollToSpy.mockRestore();
  });

  it('does nothing without a snapshot', () => {
    const {result, rerender} = renderHook(
      ({snapshot, ready}: {snapshot: null; ready: boolean}) => {
        useScrollRestoration(snapshot, ready);
      },
      {initialProps: {snapshot: null, ready: false}},
    );

    expect(result.current).toBeUndefined();
    rerender({snapshot: null, ready: true});

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('waits for the content to be ready before applying the position', () => {
    const {rerender} = renderHook(
      ({snapshot, ready}: {snapshot: {portionsCount: number; scrollY: number}; ready: boolean}) => {
        useScrollRestoration(snapshot, ready);
      },
      {initialProps: {snapshot: {portionsCount: 3, scrollY: 1400}, ready: false}},
    );

    // Список ещё не готов (каталог грузится): короткая страница обрезала
    // бы позицию - прокрутка не применяется.
    rerender({snapshot: {portionsCount: 3, scrollY: 1400}, ready: false});
    expect(scrollToSpy).not.toHaveBeenCalled();

    // Карточки на месте, порции восстановлены: позиция применена.
    rerender({snapshot: {portionsCount: 3, scrollY: 1400}, ready: true});

    expect(scrollToSpy).toHaveBeenCalledTimes(1);
    expect(scrollToSpy).toHaveBeenCalledWith(0, 1400);
  });

  it('applies the position exactly once', () => {
    const positionSnapshot = {portionsCount: 2, scrollY: 640};
    const {rerender} = renderHook(
      (props: {snapshot: {portionsCount: number; scrollY: number}; ready: boolean}) => {
        useScrollRestoration(props.snapshot, props.ready);
      },
      {initialProps: {snapshot: positionSnapshot, ready: true}},
    );

    expect(scrollToSpy).toHaveBeenCalledTimes(1);

    // Дальнейшие рендеры (наведение на карточку, обновление флага
    // избранного) позицию не дёргают повторно.
    rerender({snapshot: positionSnapshot, ready: true});
    rerender({snapshot: positionSnapshot, ready: true});

    expect(scrollToSpy).toHaveBeenCalledTimes(1);
    expect(scrollToSpy).toHaveBeenCalledWith(0, 640);
  });

  it('a new mount applies a fresh snapshot', () => {
    const {unmount} = renderHook(() => {
      useScrollRestoration({portionsCount: 1, scrollY: 300}, true);
    });

    expect(scrollToSpy).toHaveBeenCalledWith(0, 300);

    unmount();

    const {rerender} = renderHook(
      ({snapshot, ready}: {snapshot: {portionsCount: number; scrollY: number}; ready: boolean}) => {
        useScrollRestoration(snapshot, ready);
      },
      {initialProps: {snapshot: {portionsCount: 3, scrollY: 1500}, ready: false}},
    );

    rerender({snapshot: {portionsCount: 3, scrollY: 1500}, ready: true});

    expect(scrollToSpy).toHaveBeenCalledWith(0, 1500);
  });

  it('does not apply after the snapshot is dropped', () => {
    interface SnapshotShape {
      portionsCount: number;
      scrollY: number;
    }

    type MaybeSnapshot = SnapshotShape | null;
    interface MaybeSnapshotProps {
      snapshot: MaybeSnapshot;
      ready: boolean;
    }

    const initialSnapshot: MaybeSnapshot = {portionsCount: 2, scrollY: 800};
    const {rerender} = renderHook<undefined, MaybeSnapshotProps>(
      ({snapshot, ready}) => {
        useScrollRestoration(snapshot, ready);
      },
      {initialProps: {snapshot: initialSnapshot, ready: false}},
    );

    // Запись без снимка («впервые открытая главная»): восстановления нет.
    rerender({snapshot: null, ready: true});

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('applies immediately on mount when the content is ready', () => {
    // renderHook сам оборачивает монтирование в act: применения не
    // приходится ждать.
    renderHook(() => {
      useScrollRestoration({portionsCount: 1, scrollY: 120}, true);
    });

    expect(scrollToSpy).toHaveBeenCalledWith(0, 120);
  });
});
