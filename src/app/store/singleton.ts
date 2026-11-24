import {configureAppStore} from './store';

// Единственный экземпляр хранилища на приложение. С этапа 7 наполнять
// его моками больше не нужно: предложения, сессия и избранное грузят
// thunk-и с сервера, стартовые вызовы делает слой app (app-layout).
export const appStore = configureAppStore();
