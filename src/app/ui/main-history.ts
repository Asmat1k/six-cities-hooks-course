// Память состояния главной по записям истории (H7, этап 9). Живёт вне
// главной страницы и вне маршрута: главная размонтируется при уходе на
// предложение, а снимок обязан пережить этот уход.
//
// Текущее представление (город, сортировка, поиск, порции) пишет главная
// после каждого коммита; снимок по ключу записи пишет каркас при
// прокрутке (только пока на экране именно эта запись - «промежуточный»
// скролл перехода не сохраняется) и маршрут главной при уходе со страницы.
//
// Восстановление (POP «назад»): маршрут главной возвращает город в
// Redux и отображение синхронно, число порций - через initialPortions,
// прокрутку применяет useScrollRestoration после готовности списка.
// Снимок сверяется с адресом: сортировка и поиск записи должны
// совпадать с восстановленными из URL - иначе снимок чужой выдачи.

export interface MainViewDetails {
  cityName: string;
  sort: string;
  query: string;
  portionsCount: number;
}

export interface MainHistorySnapshot {
  cityName: string;
  sort: string;
  query: string;
  portionsCount: number;
  scrollY: number;
}

let latestViewDetails: MainViewDetails | null = null;
const snapshots = new Map<string, MainHistorySnapshot>();

export function saveMainViewDetails(details: MainViewDetails): void {
  latestViewDetails = details;
}

export function saveMainSnapshot(locationKey: string, scrollY: number): void {
  if (latestViewDetails === null) {
    return;
  }

  snapshots.set(locationKey, {...latestViewDetails, scrollY});
}

export function readMainSnapshot(locationKey: string): MainHistorySnapshot | undefined {
  return snapshots.get(locationKey);
}

// Тестам нужно начинать файл с чистой памятью.
export function resetMainHistory(): void {
  latestViewDetails = null;
  snapshots.clear();
}
