import {useCallback, useEffect, useState} from 'react';

// H7. `usePagedList<T>(items, pageSize, options)` - список порциями:
// на экране первая порция из pageSize карточек, следующая появляется,
// когда срабатывает IntersectionObserver на узле-детекторе (sentinel).
//
// Сброс: при смене resetKey (город, сортировка, применённый поиск или
// состав/порядок выдачи - сигнатура id) показ начинается с первой
// порции. Смена вычисляется при рендере (React-паттерн «adjusting state
// during render»): новый ключ тут же стартует с первой порции, без
// лишнего кадра со старым числом. Обновление только флага избранного в
// сигнатуру не входит - сброса нет, как и при наведении на карточку.
//
// Observer: подключается только к живому детектору и только когда есть
// остаток; cleanup отключает наблюдателя, а колбэк, поставленный в
// очередь ДО отключения, игнорируется по метке активности СВОЕГО
// запуска эффекта - «докрутил и мгновенно ушёл со страницы» не
// докладывает лишнюю порцию, и устаревший колбэк прошлого наблюдателя
// не видит true нового поколения эффектов.
//
// Восстановление: initialPortions задаёт стартовое число порций
// (возврат «назад» на ту же выдачу).

export interface UsePagedListOptions {
  // Сигнатура сброса: смена города/сортировки/поиска/состава выдачи.
  resetKey: string;
  // Начальное число порций (восстановление по «назад»); по умолчанию 1.
  initialPortions?: number;
}

export interface UsePagedListResult<T> {
  // Показанные элементы: первые portionsCount порций.
  visibleItems: readonly T[];
  // Есть ли остаток за пределами показанного.
  hasMore: boolean;
  // Показанное число порций.
  portionsCount: number;
  // Callback-ref узла-детектора: его пересечение подгружает следующую
  // порцию. Имя без суффикса Ref: значение течёт в ref-проп обычной
  // функцией, а не читается как ref в рендере.
  observeSentinel: (element: HTMLElement | null) => void;
}

// Порог срабатывания детектора: подгружаем заранее, чтобы порция
// успевала появляться до того, как список закончится на экране.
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

  // Сброс при смене ключа: вычисление при рендере, без эффекта - новый
  // город/поиск/сортировка сразу рисуются с первой порции.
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

    // jsdom (и очень старые браузеры) без IntersectionObserver: список
    // просто остаётся с текущими порциями, без подгрузки.
    if (typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    // Метка активности принадлежит одному запуску эффекта, а не хуку:
    // общий ref между поколениями не защищает - следующий эффект вернул
    // бы его в true до доставки устаревшего колбэка, и колбэк прошлого
    // наблюдателя докладывал бы порцию чужой выдаче.
    let observerActive = true;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!observerActive) {
          // Колбэк уже стоял в очереди, когда эффект закрылся: Ignore.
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
