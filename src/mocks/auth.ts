// Мок-пользователь для тестов (КТ1-era заглушка статуса). С этапа 7
// приложение проверяет настоящий сеанс через GET /login; env-флаг
// VITE_SIX_CITIES_MOCK_AUTH больше не участвует в сборке. Форма данных
// осталась: юнит-тесты и браузерные фикстуры отвечают этим пользователем
// на POST /login и GET /login.

import type {AuthInfo} from '@/entities/user';

export const MOCK_AUTH_INFO: AuthInfo = {
  name: 'Oliver Conner',
  avatarUrl: '/img/avatars/user-3.svg',
  isPro: false,
  email: 'oliver.conner@gmail.com',
  token: 'mock-token',
};
