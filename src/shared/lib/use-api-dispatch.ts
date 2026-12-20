import type {ThunkDispatch, UnknownAction} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import {useDispatch} from 'react-redux';

export const useApiDispatch = useDispatch.withTypes<ThunkDispatch<unknown, AxiosInstance, UnknownAction>>();
