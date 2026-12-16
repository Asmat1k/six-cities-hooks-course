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

export function resetMainHistory(): void {
  latestViewDetails = null;
  snapshots.clear();
}
