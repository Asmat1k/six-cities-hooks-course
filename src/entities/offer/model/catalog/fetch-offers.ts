import {createAsyncThunk} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import type {OfferPreview} from '../domain';
import {extractApiErrorMessage} from '@/shared/api/api-errors/api-errors';

export const fetchOffers = createAsyncThunk<
  OfferPreview[],
  undefined,
  {extra: AxiosInstance; rejectValue: {message: string}}
>('catalog/fetchOffers', async (_, {extra: api, rejectWithValue}) => {
  try {
    const {data} = await api.get<OfferPreview[]>('/offers');

    return data;
  } catch (error) {
    return rejectWithValue({message: extractApiErrorMessage(error)});
  }
});
