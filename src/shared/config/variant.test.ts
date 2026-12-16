import {describe, expect, it} from 'vitest';
import {
  OFFERS_PAGE_SIZE,
  OFFER_RETRY_LIMIT,
  SEARCH_DEBOUNCE_MS,
  STORAGE_PREFIX,
} from './variant';

// Регрессия синхронизации с main (коммит bfdb161 «Один набор параметров хуков
// вместо вариантов»): таблица вариантов заменена единым набором в docs/README.md,
// раздел «Параметры». Значения ниже - обязательные параметры курса, а не старый
// «вариант 3». Проверка держит src/shared/config/variant.ts в согласии с
// документацией, потому что остальные тесты обращаются к константам символически
// и сами не замечают расхождения с таблицей.
//
// recentCount (H10) здесь отсутствует намеренно: блок «Recently viewed» отнесён
// к KT-4, который вне объёма синхронизации (решение ведущего).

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
