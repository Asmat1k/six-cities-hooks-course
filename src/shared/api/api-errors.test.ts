import {AxiosError} from 'axios';
import type {AxiosResponse} from 'axios';
import {describe, expect, it} from 'vitest';
import {
  API_SERVER_UNAVAILABLE_MESSAGE,
  extractApiErrorMessage,
  getApiErrorStatus,
  isCanceledError,
  isNetworkError,
  isRetriableOfferError,
  isServerError,
} from './api-errors';

// Регрессия классификации H2 (docs/TASKS.md:234): автоповтор разрешён при
// сетевом сбое, таймауте и 5xx; 4xx и отмена - нет. Таймаут axios даёт
// ECONNABORTED/ETIMEDOUT без response - здесь он закреплён явно, настоящим
// AxiosError, а не только через mock-adapter в тестах загрузчика.

function withResponse(code: string, status: number): AxiosError {
  const response = {status, data: {}, statusText: '', headers: {}, config: {}} as AxiosResponse;

  return new AxiosError('request failed', code, {} as never, null, response);
}

describe('api-errors: H2 retry classification', () => {
  it('classifies an ECONNABORTED timeout (no response) as retriable, not as a cancellation', () => {
    const timeout = new AxiosError('timeout of 5000ms exceeded', 'ECONNABORTED');

    expect(isCanceledError(timeout)).toBe(false);
    expect(isNetworkError(timeout)).toBe(true);
    expect(isServerError(timeout)).toBe(false);
    expect(isRetriableOfferError(timeout)).toBe(true);
  });

  it('classifies an ETIMEDOUT error the same way', () => {
    expect(isRetriableOfferError(new AxiosError('timed out', 'ETIMEDOUT'))).toBe(true);
  });

  it('classifies a plain network failure as retriable', () => {
    expect(isRetriableOfferError(new AxiosError('Network Error', 'ERR_NETWORK'))).toBe(true);
  });

  it('does not retry a cancellation', () => {
    const canceled = new AxiosError('canceled', 'ERR_CANCELED');

    expect(isCanceledError(canceled)).toBe(true);
    expect(isNetworkError(canceled)).toBe(false);
    expect(isRetriableOfferError(canceled)).toBe(false);
  });

  it('retries 5xx responses and not 4xx responses', () => {
    expect(isRetriableOfferError(withResponse('ERR_BAD_RESPONSE', 500))).toBe(true);
    expect(isRetriableOfferError(withResponse('ERR_BAD_RESPONSE', 503))).toBe(true);
    expect(isRetriableOfferError(withResponse('ERR_BAD_RESPONSE', 504))).toBe(true);

    expect(isRetriableOfferError(withResponse('ERR_BAD_REQUEST', 400))).toBe(false);
    expect(isRetriableOfferError(withResponse('ERR_BAD_REQUEST', 403))).toBe(false);
    expect(isRetriableOfferError(withResponse('ERR_BAD_REQUEST', 404))).toBe(false);
  });

  it('keeps the message mapping: 400 data error, 401 session, otherwise unavailable', () => {
    expect(getApiErrorStatus(withResponse('ERR_BAD_REQUEST', 404))).toBe(404);
    expect(getApiErrorStatus(new AxiosError('Network Error', 'ERR_NETWORK'))).toBeNull();
    expect(extractApiErrorMessage(withResponse('ERR_BAD_REQUEST', 400))).toContain('submitted data');
    expect(extractApiErrorMessage(withResponse('ERR_BAD_RESPONSE', 401))).toContain('sign in');
    expect(extractApiErrorMessage(withResponse('ERR_BAD_RESPONSE', 503))).toBe(API_SERVER_UNAVAILABLE_MESSAGE);
  });

  it('treats a non-axios error as not retriable', () => {
    expect(isRetriableOfferError(new Error('boom'))).toBe(false);
  });
});
