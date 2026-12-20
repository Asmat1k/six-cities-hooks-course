import {afterEach, describe, expect, it, vi} from 'vitest';
import {MOCK_AUTH_INFO} from '@/mocks/auth';
import {readToken, saveToken, TOKEN_STORAGE_KEY} from '@/shared/api/token';
import {
  authReducer,
  checkAuth,
  login,
  logout,
  selectAuthInfo,
  selectIsCheckingAuth,
  selectLoginError,
} from './auth-slice';
import {createTestStore} from '@/test/create-test-store';

afterEach(() => {
  window.localStorage.clear();
});

describe('auth reducer and thunks', () => {
  it('starts as a guest without a pending check', () => {
    const state = authReducer(undefined, {type: 'auth/unknown'});

    expect(state.authInfo).toBeNull();
    expect(state.isChecking).toBe(false);
    expect(state.loginError).toBeNull();
  });

  it('checks nothing when there is no token: guest without a request', async () => {
    const {store, mock} = createTestStore();

    await store.dispatch(checkAuth(undefined));

    expect(selectAuthInfo(store.getState())).toBeNull();
    expect(mock.history.get).toHaveLength(0);
  });

  it('restores the session from a valid token (GET /login, 200)', async () => {
    const {store, mock} = createTestStore();

    saveToken('token-1');
    mock.onGet('/login').reply(200, MOCK_AUTH_INFO);

    await store.dispatch(checkAuth(undefined));

    expect(selectAuthInfo(store.getState())).toEqual(MOCK_AUTH_INFO);
    expect(mock.history.get[0].headers?.['X-Token']).toBe('token-1');
  });

  it('treats 401 as a guest and drops the stale token', async () => {
    const {store, mock} = createTestStore();

    saveToken('token-stale');
    mock.onGet('/login').reply(401);

    await store.dispatch(checkAuth(undefined));

    expect(selectAuthInfo(store.getState())).toBeNull();
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('shows the checking state while GET /login is in flight', async () => {
    const {store, mock} = createTestStore();

    saveToken('token-2');
    const deferred: {resolve: null | ((response: [number, typeof MOCK_AUTH_INFO]) => void)} = {
      resolve: null,
    };
    mock.onGet('/login').reply(() => new Promise((resolve) => {
      deferred.resolve = resolve;
    }));

    const pending = store.dispatch(checkAuth(undefined));

    await vi.waitFor(() => {
      expect(deferred.resolve).not.toBeNull();
    });

    expect(selectIsCheckingAuth(store.getState())).toBe(true);

    deferred.resolve?.([200, MOCK_AUTH_INFO]);
    await pending;

    expect(selectIsCheckingAuth(store.getState())).toBe(false);
    expect(selectAuthInfo(store.getState())).toEqual(MOCK_AUTH_INFO);
  });

  it('signs in through POST /login and stores the token', async () => {
    const {store, mock} = createTestStore();

    mock.onPost('/login').reply(200, MOCK_AUTH_INFO);

    await store.dispatch(login({email: 'oliver.conner@gmail.com', password: 'secret1'}));

    expect(selectAuthInfo(store.getState())).toEqual(MOCK_AUTH_INFO);
    expect(readToken()).toBe('mock-token');
    expect(mock.history.post[0].data).toBe(
      JSON.stringify({email: 'oliver.conner@gmail.com', password: 'secret1'}),
    );
  });

  it('shows a login error on 400 and stays a guest', async () => {
    const {store, mock} = createTestStore();

    mock.onPost('/login').reply(400);

    await store.dispatch(login({email: 'a@b.c', password: 'secret1'}));

    expect(selectAuthInfo(store.getState())).toBeNull();
    expect(selectLoginError(store.getState())).toBe(
      'Please check the submitted data and try again.',
    );
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('signs out through DELETE /logout and clears the token', async () => {
    const {store, mock} = createTestStore();

    mock.onPost('/login').reply(200, MOCK_AUTH_INFO);
    await store.dispatch(login({email: 'oliver.conner@gmail.com', password: 'secret1'}));

    mock.onDelete('/logout').reply(204);
    await store.dispatch(logout(undefined));

    expect(selectAuthInfo(store.getState())).toBeNull();
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(mock.history.delete[0].headers?.['X-Token']).toBe('mock-token');
  });

  it('finishes the local session even when DELETE /logout fails', async () => {
    const {store, mock} = createTestStore();

    mock.onPost('/login').reply(200, MOCK_AUTH_INFO);
    await store.dispatch(login({email: 'oliver.conner@gmail.com', password: 'secret1'}));

    mock.onDelete('/logout').networkError();
    await store.dispatch(logout(undefined));

    expect(selectAuthInfo(store.getState())).toBeNull();
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('does not drop a newer login session when an old slow logout settles (#119)', async () => {
    const {store, mock} = createTestStore();

    mock.onPost('/login').replyOnce(200, MOCK_AUTH_INFO);
    await store.dispatch(login({email: 'oliver.conner@gmail.com', password: 'secret1'}));
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBe(MOCK_AUTH_INFO.token);

    let settleDelete: (value: [number, undefined]) => void = () => undefined;

    mock.onDelete('/logout').reply(() => new Promise<[number, undefined]>((resolve) => {
      settleDelete = resolve;
    }));
    const pendingLogout = store.dispatch(logout(undefined));

    const newer = {...MOCK_AUTH_INFO, email: 'second.user@example.com', token: 'token-b'};

    mock.onPost('/login').replyOnce(200, newer);
    await store.dispatch(login({email: 'second.user@example.com', password: 'secret2'}));

    settleDelete([204, undefined]);
    await pendingLogout;

    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('token-b');
    expect(selectAuthInfo(store.getState())).toMatchObject({email: 'second.user@example.com', token: 'token-b'});
    expect(readToken()).toBe('token-b');
  });
});
