import {appStore as createdAppStore} from './singleton';

export const appStore = createdAppStore;
export {configureAppStore} from './store';
export type {AppStore, AppDispatch, AppStoreState, ConfigureAppStoreOptions} from './store';
