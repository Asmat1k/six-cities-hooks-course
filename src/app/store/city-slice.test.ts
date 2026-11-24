import {describe, expect, it} from 'vitest';
import {changeCity, cityReducer, selectCityName, DEFAULT_CITY_NAME} from './city-slice';

// Тесты среза выбранного города (этап 6; проверки переехали сюда при
// разделении хранилища по предметным областям на этапе 9). Редьюсер -
// чистая функция, проверяется напрямую.

describe('city reducer', () => {
  it('starts with Paris (ТЗ, раздел 3.1)', () => {
    const state = cityReducer(undefined, {type: 'city/unknown'});

    expect(state.cityName).toBe('Paris');
    expect(DEFAULT_CITY_NAME).toBe('Paris');
  });

  it('changes the selected city', () => {
    const state = cityReducer(undefined, changeCity('Amsterdam'));

    expect(state.cityName).toBe('Amsterdam');
  });

  it('exposes the city through the selector', () => {
    const state = {city: cityReducer(undefined, changeCity('Brussels'))};

    expect(selectCityName(state)).toBe('Brussels');
  });
});
