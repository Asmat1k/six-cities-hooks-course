import {createAsyncThunk, createSlice} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import type {AuthInfo} from '@/entities/user';
import {
  API_SERVER_UNAVAILABLE_MESSAGE,
  extractApiErrorMessage,
  getApiErrorStatus,
} from '@/shared/api/api-errors';
import {readToken, removeToken, saveToken} from '@/shared/api/token';
import type {AppStoreState} from './root-state';

export interface AuthState {
  authInfo: AuthInfo | null;
  isChecking: boolean;
  verifiedToken: string | null;
  loginError: string | null;
  sessionError: string | null;
}

const initialState: AuthState = {
  authInfo: null,
  isChecking: false,
  verifiedToken: null,
  loginError: null,
  sessionError: null,
};

export const AUTH_LOGIN_ERROR_MESSAGE =
  'We could not sign you in. Please check your email and password.';

export interface SessionCheckResult {
  authInfo: AuthInfo | null;
  verifiedToken: string | null;
}

export const checkAuth = createAsyncThunk<
  SessionCheckResult,
  undefined,
  {extra: AxiosInstance; rejectValue: {message: string}}
>('auth/checkAuth', async (_, {extra: api, rejectWithValue}) => {
  if (readToken() === null) {
    return {authInfo: null, verifiedToken: null};
  }

  try {
    const {data} = await api.get<AuthInfo>('/login');

    return {authInfo: data, verifiedToken: readToken()};
  } catch (error) {
    if (getApiErrorStatus(error) === 401) {
      removeToken();

      return {authInfo: null, verifiedToken: null};
    }

    return rejectWithValue({message: extractApiErrorMessage(error)});
  }
});

export interface LoginCredentials {
  email: string;
  password: string;
}

export const login = createAsyncThunk<
  AuthInfo,
  LoginCredentials,
  {extra: AxiosInstance; state: AppStoreState; rejectValue: {message: string}}
>('auth/login', async (credentials, {extra: api, rejectWithValue}) => {
  try {
    const {data} = await api.post<AuthInfo>('/login', credentials);

    saveToken(data.token);

    return data;
  } catch (error) {
    return rejectWithValue({message: extractApiErrorMessage(error)});
  }
});

export const logout = createAsyncThunk<string | null, undefined, {extra: AxiosInstance}>(
  'auth/logout',
  async (_, {extra: api}) => {
    const tokenAtStart = readToken();

    try {
      await api.delete('/logout');
    } catch {
      void 0;
    }

    if (readToken() === tokenAtStart) {
      removeToken();
    }

    return tokenAtStart;
  },
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(checkAuth.pending, (state) => {
        state.isChecking = true;
        state.sessionError = null;
      })
      .addCase(checkAuth.fulfilled, (state, action) => {
        state.authInfo = action.payload.authInfo;
        state.verifiedToken = action.payload.verifiedToken;
        state.isChecking = false;
        state.sessionError = null;
      })
      .addCase(checkAuth.rejected, (state, action) => {
        state.authInfo = null;
        state.verifiedToken = null;
        state.isChecking = false;
        state.sessionError = action.payload?.message ?? API_SERVER_UNAVAILABLE_MESSAGE;
      })
      .addCase(login.pending, (state) => {
        state.loginError = null;
      })
      .addCase(login.fulfilled, (state, action) => {
        state.authInfo = action.payload;
        state.loginError = null;
        state.verifiedToken = action.payload.token;
        state.sessionError = null;
      })
      .addCase(login.rejected, (state, action) => {
        state.loginError = action.payload?.message ?? AUTH_LOGIN_ERROR_MESSAGE;
      })
      .addCase(logout.pending, (state) => {
        state.authInfo = null;
        state.sessionError = null;
      })
      .addCase(logout.fulfilled, (state, action) => {
        if (action.payload === null) {
          if (state.authInfo !== null) {
            return;
          }
        } else if (state.verifiedToken !== action.payload) {
          return;
        }

        state.authInfo = null;
        state.verifiedToken = null;
        state.sessionError = null;
        state.loginError = null;
      });
  },
});

export const authReducer = authSlice.reducer;

export const selectAuthInfo = (state: {auth: AuthState}): AuthInfo | null => state.auth.authInfo;
export const selectIsCheckingAuth = (state: {auth: AuthState}): boolean => state.auth.isChecking;
export const selectVerifiedToken = (state: {auth: AuthState}): string | null =>
  state.auth.verifiedToken;
export const selectLoginError = (state: {auth: AuthState}): string | null => state.auth.loginError;
export const selectAuthCheckError = (state: {auth: AuthState}): string | null =>
  state.auth.sessionError;
