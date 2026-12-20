export interface Location {
  latitude: number;
  longitude: number;
  zoom: number;
}

export interface City {
  name: string;
  location: Location;
}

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

export const DEFAULT_CITY_NAME = 'Paris';

export function getCityByName(cityName: string): City {
  return CITIES[cityName] ?? CITIES[DEFAULT_CITY_NAME];
}
