// Параметры учебного варианта 3 из таблицы в docs/README.md:
//   delay поиска (H1) - 500 мс, префикс ключей localStorage (H6) - sc-charlie,
//   retries автоповтора предложения (H2) - 3, pageSize порции списка (H7) - 8.
// Значения обязательны: использовать нужно именно их, а не «из примера».

export const SEARCH_DEBOUNCE_MS = 500;
export const STORAGE_PREFIX = 'sc-charlie';
export const OFFER_RETRY_LIMIT = 3;
export const OFFERS_PAGE_SIZE = 8;
