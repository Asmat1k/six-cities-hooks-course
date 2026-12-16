// Параметры хуков из таблицы в docs/README.md (раздел «Параметры»):
//   delay поиска (H1) - 400 мс, префикс ключей localStorage (H6, H10) - six-cities,
//   retries автоповтора предложения (H2) - 2, pageSize порции списка (H7) - 6,
//   recentCount «Recently viewed» (H10) - 4.
// Значения одинаковы для всех и обязательны: использовать нужно именно их,
// а не «из примера». Старый префикс нужен только для миграции ключей.

export const SEARCH_DEBOUNCE_MS = 400;
export const STORAGE_PREFIX = 'six-cities';
export const LEGACY_STORAGE_PREFIX = 'sc-charlie';
export const OFFER_RETRY_LIMIT = 2;
export const OFFERS_PAGE_SIZE = 6;
export const RECENT_VIEWED_LIMIT = 4;
