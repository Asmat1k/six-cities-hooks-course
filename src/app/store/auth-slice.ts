import {createAsyncThunk, createSlice} from '@reduxjs/toolkit';
import type {AxiosInstance} from 'axios';
import type {AuthInfo} from '@/entities/user';
import {getApiErrorStatus, extractApiErrorMessage} from '@/shared/api/api-errors';
import {readToken, removeToken, saveToken} from '@/shared/api/token';
import type {AppStoreState} from './root-state';

// Сессия пользователя (этап 7): проверка при старте (GET /login по токену
// из localStorage), вход (POST /login), выход (DELETE /logout). Статус
// живёт в Redux, им же руководствуются приватный маршрут и шапка.

export interface AuthState {
  authInfo: AuthInfo | null;
  // Идёт проверка сеанса при старте (GET /login по токену).
  isChecking: boolean;
  // Токен, для которого сеанс уже подтверждён (GET /login, вход, выход -
  // выход подтверждает «без токена»). Маршруты сравнивают его с текущим
  // токеном в хранилище: совпадение значит, что статусу сессии можно
  // верить, иначе приватный маршрут отправит вошедшего на /login до
  // ответа сервера.
  verifiedToken: string | null;
  loginError: string | null;
}

const initialState: AuthState = {
  authInfo: null,
  isChecking: false,
  verifiedToken: null,
  loginError: null,
};

export const AUTH_LOGIN_ERROR_MESSAGE =
  'We could not sign you in. Please check your email and password.';

// Итог проверки сеанса: не только пользователь, но и токен, для которого
// этот итог верен. После 401 токен удалён - подтверждён «без токена».
export interface SessionCheckResult {
  authInfo: AuthInfo | null;
  verifiedToken: string | null;
}

export const checkAuth = createAsyncThunk<SessionCheckResult, undefined, {extra: AxiosInstance}>(
  'auth/checkAuth',
  async (_, {extra: api}) => {
    // Токена нет - проверять нечего: гость без запроса.
    if (readToken() === null) {
      return {authInfo: null, verifiedToken: null};
    }

    try {
      const {data} = await api.get<AuthInfo>('/login');

      return {authInfo: data, verifiedToken: readToken()};
    } catch (error) {
      // 401 - токен недействителен, убираем его. Сетевая ошибка токен
      // не портит: после восстановления сети пользователь войдёт заново.
      if (getApiErrorStatus(error) === 401) {
        removeToken();
      }

      return {authInfo: null, verifiedToken: readToken()};
    }
  },
);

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

    // Токен пришёл - сохраняем: дальше его несёт перехватчик axios.
    saveToken(data.token);

    return data;
  } catch (error) {
    return rejectWithValue({message: extractApiErrorMessage(error)});
  }
});

export const logout = createAsyncThunk<null, undefined, {extra: AxiosInstance}>(
  'auth/logout',
  async (_, {extra: api}) => {
    try {
      await api.delete('/logout');
    } catch {
      // Сеть недоступна - локальный сеанс всё равно завершаем: токен
      // удалён ниже, сервер по нему больше ничего не подтвердит.
    }

    removeToken();

    return null;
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
      })
      .addCase(checkAuth.fulfilled, (state, action) => {
        state.authInfo = action.payload.authInfo;
        state.verifiedToken = action.payload.verifiedToken;
        state.isChecking = false;
      })
      .addCase(checkAuth.rejected, (state) => {
        state.authInfo = null;
        state.isChecking = false;
      })
      .addCase(login.pending, (state) => {
        state.loginError = null;
      })
      .addCase(login.fulfilled, (state, action) => {
        state.authInfo = action.payload;
        state.loginError = null;
        // Свежий вход подтверждён самим ответом POST /login.
        state.verifiedToken = action.payload.token;
      })
      .addCase(login.rejected, (state, action) => {
        state.loginError = action.payload?.message ?? AUTH_LOGIN_ERROR_MESSAGE;
      })
      .addCase(logout.pending, (state) => {
        // Локальный выход мгновенный: шапка перестаёт показывать email,
        // токен удаляется в thunk-е, DELETE /logout доезжает фоном.
        state.authInfo = null;
        // Гость по построению - «без токена» подтверждён самим выходом.
        state.verifiedToken = null;
      });
  },
});

export const authReducer = authSlice.reducer;

export const selectAuthInfo = (state: {auth: AuthState}): AuthInfo | null => state.auth.authInfo;
export const selectIsCheckingAuth = (state: {auth: AuthState}): boolean => state.auth.isChecking;
export const selectVerifiedToken = (state: {auth: AuthState}): string | null =>
  state.auth.verifiedToken;
export const selectLoginError = (state: {auth: AuthState}): string | null => state.auth.loginError;
