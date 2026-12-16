import {isAxiosError} from 'axios';
import type {AxiosError, AxiosResponse} from 'axios';

// Классификация ошибок сервера для thunk-ов и хуков этапов 7-9.
// Три случая, которые приложение различает:
//   - отмена запроса (AbortController / promise.abort()) - НЕ ошибка:
//     пользователь просто ушёл со страницы или сменил id;
//   - 404 - «данных нет» (несуществующее предложение);
//   - сетевая ошибка (нет ответа) или 5xx - «сервер недоступен»,
//     такие запросы можно повторять (H2).

export function isCanceledError(error: unknown): boolean {
  return isAxiosError(error) && error.code === 'ERR_CANCELED';
}

export function hasApiResponse(error: unknown): error is AxiosError & {response: AxiosResponse} {
  return isAxiosError(error) && error.response !== undefined;
}

export function getApiErrorStatus(error: unknown): number | null {
  return hasApiResponse(error) ? error.response.status : null;
}

// Сетевой сбой - ответа не было вовсе (обрыв, таймаут 5000 мс, офлайн).
// Отменённый запрос сюда не попадает: это не сбой.
export function isNetworkError(error: unknown): boolean {
  return isAxiosError(error) && error.response === undefined && !isCanceledError(error);
}

// Ответ 5xx - сбой на стороне сервера: для H2 такой запрос тоже можно
// повторить автоматически. 4xx (404, 400, 401, 409) сюда не входят.
export function isServerError(error: unknown): boolean {
  if (!hasApiResponse(error) || isCanceledError(error)) {
    return false;
  }

  const status = error.response.status;

  return status >= 500 && status <= 599;
}

// Узкая проверка для автоповтора H2: сетевой сбой (нет ответа, таймаут)
// или 5xx. Глобальная классификация ошибок не меняется.
export function isRetriableOfferError(error: unknown): boolean {
  return isNetworkError(error) || isServerError(error);
}

export const API_SERVER_UNAVAILABLE_MESSAGE =
  'We could not load the data. Check your connection and try again in a minute.';

export function extractApiErrorMessage(error: unknown): string {
  if (hasApiResponse(error)) {
    const status = error.response.status;

    // 400 на входе или отправке отзыва - вина данных, а не сети.
    if (status === 400) {
      return 'Please check the submitted data and try again.';
    }

    if (status === 401) {
      return 'Your session has expired. Please sign in again.';
    }
  }

  return API_SERVER_UNAVAILABLE_MESSAGE;
}
