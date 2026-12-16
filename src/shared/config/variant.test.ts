import {describe, expect, it} from 'vitest';
import {
  OFFERS_PAGE_SIZE,
  OFFER_RETRY_LIMIT,
  SEARCH_DEBOUNCE_MS,
  STORAGE_PREFIX,
} from './variant';

describe('shared/config/variant - single hook-parameters set (docs/README.md, Параметры)', () => {
  it('search debounce H1 delay is 400 ms', () => {
    expect(SEARCH_DEBOUNCE_MS).toBe(400);
  });

  it('offer auto-retry H2 limit is 2 (TASKS.md:234)', () => {
    expect(OFFER_RETRY_LIMIT).toBe(2);
  });

  it('localStorage key prefix H6/H10 is "six-cities" (TASKS.md:123)', () => {
    expect(STORAGE_PREFIX).toBe('six-cities');
  });

  it('list page size H7 is 6 cards', () => {
    expect(OFFERS_PAGE_SIZE).toBe(6);
  });
});
