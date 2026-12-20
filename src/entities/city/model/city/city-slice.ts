import {createSlice, type PayloadAction} from '@reduxjs/toolkit';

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
