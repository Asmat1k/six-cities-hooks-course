// Токен авторизации сервера (docs/PROJECT.md, раздел 9): POST /login
// отдаёт токен, каждый следующий запрос несёт его в заголовке X-Token.
// В SPA токен живёт в localStorage под ключом six-cities-token - так
// сеанс переживает перезагрузку страницы.
//
// Ошибки хранилища (квота, приватный режим) не роняют приложение:
// токен - просто строка, работать без него значит работать гостем.

export const TOKEN_STORAGE_KEY = 'six-cities-token';

export function readToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Хранилище недоступно: токен останется только в памяти на время
    // сеанса, перезагрузка потребует новый вход.
  }
}

export function removeToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Нечего удалять - уже пусто.
  }
}
