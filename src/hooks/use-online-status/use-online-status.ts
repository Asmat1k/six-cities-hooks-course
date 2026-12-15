import {useSyncExternalStore} from 'react';

// H11. `useOnlineStatus()` - статус сети (`navigator.onLine`) как внешнее
// хранилище: useSyncExternalStore подписывается на события `online` /
// `offline` окна, а не связка «эффект + состояние».
//
// Почему так лучше: у эффекта со setState есть кадр рассинхрона - между
// событием и ре-рендером хук ответил бы устаревшим значением, а StrictMode
// запускал бы подписку дважды. useSyncExternalStore же читает снапшот
// синхронно с рендером, гарантирует одну подписку и не мигает на
// гидратации (серверный снапшот - «в сети»: плачка не вспыхивает на
// первом кадре, состояние подтвердится сразу после монтирования).
//
// Подписка и снапшоты - стабильные функции модуля: провайдеру не нужно
// пересоздавать их на каждом рендере, а отписка строго симметрична
// подписке - оба слушателя снимаются теми же именами.

export function subscribeToOnlineStatus(onStoreChange: () => void): () => void {
  window.addEventListener('online', onStoreChange);
  window.addEventListener('offline', onStoreChange);

  return () => {
    window.removeEventListener('online', onStoreChange);
    window.removeEventListener('offline', onStoreChange);
  };
}

export function getOnlineStatusSnapshot(): boolean {
  return navigator.onLine;
}

// Серверный снапшот для useSyncExternalStore: SPA не рендерится на
// сервере, значение нужно только для полноты контракта хука.
function getServerOnlineStatusSnapshot(): boolean {
  return true;
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeToOnlineStatus,
    getOnlineStatusSnapshot,
    getServerOnlineStatusSnapshot,
  );
}
