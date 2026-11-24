import {createSlice, type PayloadAction} from '@reduxjs/toolkit';

// Выбранный город (этап 6, срез «город» этапа 9). Источник правды для
// главной - Redux; сортировка и поиск живут в адресе строки (H4) и
// сюда не дублируются.

// Город по умолчанию из ТЗ (PROJECT.md, раздел 3.1): Paris.
export const DEFAULT_CITY_NAME = 'Paris';

export interface CityState {
  cityName: string;
}

const initialState: CityState = {
  cityName: DEFAULT_CITY_NAME,
};

const citySlice = createSlice({
  name: 'city',
  initialState,
  reducers: {
    changeCity(state, action: PayloadAction<string>) {
      state.cityName = action.payload;
    },
  },
});

export const {changeCity} = citySlice.actions;
export const cityReducer = citySlice.reducer;

export const selectCityName = (state: {city: CityState}): string => state.city.cityName;
