/// <reference types="vite/client" />

// Типы переменных окружения Vite.
// VITE_API_URL - базовый адрес сервера (docs/SETUP.md, раздел 1): пустое
// значение означает адрес по умолчанию из docs/PROJECT.md, раздел 9.
// VITE_API_JITTER - dev-задержка ответов axios для показа гонок (README,
// «Как увидеть гонку запросов»); в production не действует.
// VITE_YANDEX_MAPS_KEY - ключ JS API Яндекс Карт (этап 5, H5): задаётся в
// .env.local, в репозиторий не попадает. Пустое значение или отсутствие
// переменной - режим «без ключа»: вместо карты сообщение.
// VITE_SIX_CITIES_MOCK_AUTH - флаг демопользователя КТ1; с этапа 7
// авторизация настоящая и флаг не используется.
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_API_JITTER?: string;
  readonly VITE_SIX_CITIES_MOCK_AUTH?: string;
  readonly VITE_YANDEX_MAPS_KEY?: string;
}
