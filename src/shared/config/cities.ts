import type {City} from '@/entities/offer';

// Шесть городов ТЗ (PROJECT.md, раздел 3.1) - справочные данные
// приложения, а не сервера: сервер работает только с этими городами, но
// эндпоинта «список городов» у него нет. Названия нужны вкладкам и
// странице входа, координаты - центру карты (H5).

function makeCity(name: string, latitude: number, longitude: number): City {
  return {
    name,
    location: {
      latitude,
      longitude,
      zoom: 10,
    },
  };
}

export const CITY_NAMES: readonly string[] = [
  'Paris',
  'Cologne',
  'Brussels',
  'Amsterdam',
  'Hamburg',
  'Dusseldorf',
];

export const CITIES: Readonly<Record<string, City>> = {
  Paris: makeCity('Paris', 48.85661, 2.35222),
  Cologne: makeCity('Cologne', 50.938361, 6.959811),
  Brussels: makeCity('Brussels', 50.846557, 4.351697),
  Amsterdam: makeCity('Amsterdam', 52.38333, 4.9),
  Hamburg: makeCity('Hamburg', 53.550341, 10.000654),
  Dusseldorf: makeCity('Dusseldorf', 51.225401, 6.776313),
};

// Город по умолчанию из ТЗ (PROJECT.md, раздел 3.1): Paris.
export const DEFAULT_CITY_NAME = 'Paris';

// Центр города по названию: неизвестное имя - не ошибка приложения,
// показываем город по умолчанию.
export function getCityByName(cityName: string): City {
  return CITIES[cityName] ?? CITIES[DEFAULT_CITY_NAME];
}
