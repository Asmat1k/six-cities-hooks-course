import {isAxiosError} from 'axios';
import type {AxiosError, AxiosResponse} from 'axios';

export function isCanceledError(error: unknown): boolean {
  return isAxiosError(error) && error.code === 'ERR_CANCELED';
}

export function hasApiResponse(error: unknown): error is AxiosError & {response: AxiosResponse} {
  return isAxiosError(error) && error.response !== undefined;
}

export function getApiErrorStatus(error: unknown): number | null {
  return hasApiResponse(error) ? error.response.status : null;
}

export function isNetworkError(error: unknown): boolean {
  return isAxiosError(error) && error.response === undefined && !isCanceledError(error);
}

export function isServerError(error: unknown): boolean {
  if (!hasApiResponse(error) || isCanceledError(error)) {
    return false;
  }

  const status = error.response.status;

  return status >= 500 && status <= 599;
}

export function isRetriableOfferError(error: unknown): boolean {
  return isNetworkError(error) || isServerError(error);
}

export const API_SERVER_UNAVAILABLE_MESSAGE =
  'We could not load the data. Check your connection and try again in a minute.';

export function extractApiErrorMessage(error: unknown): string {
  if (hasApiResponse(error)) {
    const status = error.response.status;

    if (status === 400) {
      return 'Please check the submitted data and try again.';
    }

    if (status === 401) {
      return 'Your session has expired. Please sign in again.';
    }
  }

  return API_SERVER_UNAVAILABLE_MESSAGE;
}
