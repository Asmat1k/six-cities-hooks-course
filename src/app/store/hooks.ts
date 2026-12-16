import {useDispatch, useSelector, useStore} from 'react-redux';
import type {AppDispatch, AppStore, AppStoreState} from './app-slice-types';

export const useAppStore = useStore.withTypes<AppStore>();
export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<AppStoreState>();
