# Настройка окружения

## 0. Создание проекта и версии (H0)

Проект создаётся с нуля:

```bash
npm create vite@latest six-cities -- --template react-ts
```

Версии на ноябрь 2026 - берите последние из этих линеек (`npm outdated` покажет, что отстаёт):

| Пакет | Версия | Когда ставить |
|-------|--------|---------------|
| Node.js | **24.15+** (jsdom 31 требует ^24.15; `eslint-config-htmlacademy` 11 требует 24+; React Router 8 требует 22.22+) | до начала |
| `react`, `react-dom`, `@types/react`, `@types/react-dom` | 19.3 | этап 1 (приходят с шаблоном Vite) |
| `vite`, `@vitejs/plugin-react` | 8, 6 | этап 1 |
| `typescript` | **7.0** для проверки типов + пакет совместимости TypeScript 6 для линтера, см. раздел 0.1 | этап 1 |
| `eslint`, `eslint-config-htmlacademy`, `eslint-plugin-react-hooks` | 10, 11 (пресет `eslint-config-htmlacademy/react-typescript`), 7 | этап 1 |
| `vitest`, `@testing-library/react`, `@testing-library/dom`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom` | vitest 5, `@testing-library/react` 16, `@testing-library/dom` 10, остальные - последние | этап 1 |
| `react-router` | 8 (не `react-router-dom`) | этап 3 |
| `@reduxjs/toolkit`, `react-redux` | 2, 9 | этап 6 |
| `axios`, `axios-mock-adapter` | последние | этап 7 |
| `@yandex/ymaps3-types` | последняя | этап 5 |

### Скрипты

Шаблон Vite даёт только `dev`, `build`, `lint` и `preview`. В проекте обязателен такой набор:

```json
"scripts": {
  "dev": "vite",
  "start": "vite",
  "build": "npm run typecheck && vite build",
  "lint": "eslint .",
  "typecheck": "node node_modules/typescript7/bin/tsc -b",
  "test": "vitest run",
  "preview": "vite preview"
}
```

Дальше везде используются `npm start`, `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

### 0.1. TypeScript 7

TypeScript 7 - компилятор, переписанный на Go, проверка типов в разы быстрее. Но `typescript-eslint` (на нём построен линтер академии) пока работает только с API TypeScript до 6.0 и с TypeScript 7 падает с ошибкой `typescript-eslint does not support TS 7.0`.

Решение - поставить оба, под разными именами:

```json
"devDependencies": {
  "typescript": "npm:@typescript/typescript6@^6.0.2",
  "typescript7": "npm:typescript@^7.0.2"
}
```

- `typescript` - официальный пакет совместимости от команды TypeScript с API версии 6. Его подхватывают ESLint, `typescript-eslint` и редактор. Его бинарник называется `tsc6`.
- `typescript7` - сам TypeScript 7, только для проверки типов. Бинарник `tsc` в `node_modules/.bin` - от него.
- Проверяйте типы только через `npm run typecheck`, а не через `npx tsc`.
- В скрипте `typecheck` нужен флаг `-b`, а не `-p .`: корневой `tsconfig.json` шаблона Vite только ссылается (`references`) на `tsconfig.app.json` и `tsconfig.node.json`, поэтому `tsc -p .` ничего не проверяет и всегда «зелёный».

Когда `typescript-eslint` выпустит поддержку TypeScript 7, оба пакета заменяются одним `typescript@7`.

**Перечисления.** Шаблон Vite включает в `tsconfig.app.json` опцию `erasableSyntaxOnly: true`, и `enum` даёт ошибку TS1294. Делайте перечисления объектом `as const` и типом-объединением:

```ts
export const SortType = {
  Popular: 'Popular',
  PriceLowToHigh: 'Price: low to high',
} as const;

export type SortType = (typeof SortType)[keyof typeof SortType];
```

Документация по ключевым библиотекам (читать до начала, а не после ошибки):

- React: https://react.dev/learn
- React Router: https://reactrouter.com/start/modes (нужен режим Data: `createBrowserRouter`)
- Redux Toolkit: https://redux-toolkit.js.org/tutorials/quick-start
- Vite: https://vite.dev/guide/
- Vitest: https://vitest.dev/guide/

## 1. Сервер

Серверы с одинаковым API - фронтенд работает с любым, меняется только базовый адрес:

| Сервер | Адрес | Когда |
|--------|-------|-------|
| Сервер HTML Academy | `https://14.design.htmlacademy.pro/six-cities` | основной |
| Другие наборы данных академии | `https://15.design.htmlacademy.pro/six-cities`, `https://16.design.htmlacademy.pro/six-cities` | тот же API, другие данные |
| Учебный сервер курса | `http://localhost:3000/six-cities` - исходники: https://github.com/AndreyOsipuk/six-cities-server | если сервер академии недоступен, и для этапов 7-9: в нём есть режим задержек и случайных ошибок для проверки гонок, повторов и отката |

Документация API:

- интерактивная (RapiDoc): https://14.design.htmlacademy.pro/spec/six-cities
- спецификация OpenAPI 3.0.1 в JSON - для Postman, Insomnia, Swagger Editor: https://14.design.htmlacademy.pro/spec/project/six-cities
- спецификация сервера курса: https://github.com/AndreyOsipuk/six-cities-server/blob/main/docs/openapi.yaml

Исходники сервера академии не публикуются.

**Сервер курса** на общий хостинг пока не выложен, запускается локально: `npm install`, `npm start` → `http://localhost:3000/six-cities`. Режим задержек и ошибок описан в его README, раздел [«Режим разработки: задержки и ошибки»](https://github.com/AndreyOsipuk/six-cities-server#режим-разработки-задержки-и-ошибки): переменные `DEV_TOOLS`, `DELAY_MS`, `DELAY_MIN_MS`, `DELAY_MAX_MS`, `ERROR_RATE`, `ERROR_ROUTES` и параметры одного запроса `?__delay=3000`, `?__fail=503`, `?__fail=network`.

**Два предупреждения про сервер академии:**

- Данные общие для всех студентов: ваши отзывы видят все.
- Токен - это base64 от email. Одинаковый email = общий аккаунт и общее избранное. Входите с уникальным email `<фамилия>-<имя>@example.com` (например `ivanov-3@example.com`) и выдуманным паролем (буква + цифра). Реальные адреса и пароли не используйте.

Базовый адрес вынесите в переменную окружения, чтобы переключаться без правки кода:

```ts
const BACKEND_URL = import.meta.env.VITE_API_URL || 'https://14.design.htmlacademy.pro/six-cities';
```

Именно `||`, а не `??`: строка `VITE_API_URL=` в `.env` даёт пустую строку, `??` её пропустит, и запросы уйдут на адрес вашего же сайта.

## 2. Яндекс Карты (H5)

Карта в проекте - только Яндекс Карты, JS API 3.0.

1. Войдите в Яндекс ID и откройте кабинет разработчика: https://developer.tech.yandex.ru/services
2. «Подключить API» → **JavaScript API и HTTP Геокодер** → бесплатный тариф.
3. В настройках ключа ограничьте **HTTP Referer**: `localhost`, `127.0.0.1`. Для проверки с телефона добавьте и локальный IP компьютера из вывода Vite (`npm start -- --host`, строка `Network`, например `192.168.1.5`), иначе на телефоне карта ответит `403`.
4. Ключ активируется до 15 минут, до этого API отвечает `403`.

Ключ - в `.env.local` (не коммитится):

```
VITE_YANDEX_MAPS_KEY=ваш-ключ
```

В репозиторий - `.env.example`:

```
VITE_YANDEX_MAPS_KEY=
VITE_API_URL=
VITE_API_JITTER=false
```

- Документация: https://yandex.ru/maps-api/docs/js-api/index.html
- Типы: `npm i -D @yandex/ymaps3-types`
- Координаты в Яндекс Картах - **`[долгота, широта]`**, а сервер отдаёт `latitude` / `longitude`. Перепутаете порядок - маркеры уедут не туда.
- Leaflet и OpenStreetMap не используйте.

## 3. Тесты

Vitest + React Testing Library + jsdom. Браузеры не скачиваются, интернет тестам не нужен.

- Ответы сервера в тестах подменяйте через `axios-mock-adapter`.
- API Яндекс Карт в тестах H5 - мок, без загрузки скрипта.
- `IntersectionObserver` в jsdom нет - мок в тестах H7.
- `window.matchMedia` в jsdom тоже нет - мок в тестах H12 и в тестах компонентов, которые используют `useMediaQuery`.
- Таймеры (H1) - `vi.useFakeTimers()` и `vi.advanceTimersByTime()`.

### 3.1. Минимальная настройка Vitest

Настройки тестов живут в том же `vite.config.ts`, что и сборка. `defineConfig` берите из `vitest/config` - он знает про секцию `test`:

```ts
// vite.config.ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/setup-tests.ts',
    globals: false,
  },
});
```

```ts
// src/setup-tests.ts
import '@testing-library/jest-dom/vitest';
```

С `globals: false` функции `describe`, `it`, `expect`, `vi` импортируйте из `vitest` явно.

Когда на этапе 9 подключите React Compiler, добавляйте плагин в этот же конфиг, не затирая `test` - общий пример в разделе 7.

## 4. Внешние ресурсы

Никаких сторонних CDN (Google Fonts, unpkg и т. п.): стили - локально из вёрстки, шрифт системный, скрипт подключается только один - API Яндекс Карт.

## 5. Покрытие и роутер в тестах

- Покрытие: `npm i -D @vitest/coverage-v8`, запуск `npx vitest run --coverage --coverage.include=src/hooks`. Порог 90% можно зафиксировать в `vite.config.ts` (`test.coverage.thresholds`), тогда запуск с `--coverage` упадёт, если покрытие просядет.
- Хуки с React Router (H2, H4, H7) тестируются в обёртке `MemoryRouter` с нужным `initialEntries`.
- Хуки с Redux (H2, H8, H9) - в обёртке `Provider` с тестовым стором.

## 6. Линтер (H0)

Шаблон `create-vite` ставит линтер oxlint (`"lint": "oxlint"`, файл `.oxlintrc.json`). В проекте линтер - ESLint с конфигом академии, поэтому oxlint удалите:

```bash
npm rm oxlint
rm .oxlintrc.json
```

и поменяйте скрипт: `"lint": "eslint ."`.

`eslint-plugin-react-hooks` 7 подключается в flat config (`eslint.config.js`):

```js
import reactHooks from 'eslint-plugin-react-hooks';

import htmlacademy from 'eslint-config-htmlacademy/react-typescript';

export default [
  ...htmlacademy,
  reactHooks.configs.flat.recommended,
];
```

В пресет `recommended` уже входят правила React Compiler (`set-state-in-effect`, `refs`, `set-state-in-render` и другие). Отдельный `eslint-plugin-react-compiler` не нужен.

## 7. React Compiler (M7)

В Vite 8 опции `babel` у `@vitejs/plugin-react` больше нет - компилятор подключается отдельным плагином:

```bash
npm i -D @rolldown/plugin-babel @babel/core babel-plugin-react-compiler @types/babel__core
```

Плагин добавляется в тот же `vite.config.ts`, где уже есть секция `test` из раздела 3.1. Общий конфиг:

```ts
// vite.config.ts
import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  test: {
    environment: 'jsdom',
    setupFiles: './src/setup-tests.ts',
    globals: false,
  },
});
```

Есть и экспериментальный вариант на Rust - `react({ compiler: true })` с пакетом `oxc-transform-react` (версию берите из `peerDependencies` `@vitejs/plugin-react`). В проекте используйте вариант через Babel: он стабильный.

Чтобы видеть, какие компоненты компилятор пропустил и почему: `react({ compiler: { logDiagnostics: true } })` в Rust-варианте или диагностика ESLint-правил компилятора в Babel-варианте.

## 8. View Transitions (M3)

`<ViewTransition>` опирается на View Transition API браузера. Проверяйте в актуальных Chrome или Яндекс Браузере. В браузере без поддержки обновление просто проходит без анимации - это нормально, ошибок быть не должно.

## 9. Бонус: Next.js (N1)

- Отдельный репозиторий `six-cities-next`, создаётся через `npx create-next-app@latest` (TypeScript, App Router). Next.js - последняя 16.x, Node.js 24.15+ (Next 16 требует от 20.9, но держите одну версию Node для обоих проектов).
- Запуск: `next build && next start`. Деплой на Vercel не нужен.
- Шрифты: в вёрстке системный шрифт, `next/font` не нужен. Если хочется Inter, как в Figma, - положите свои файлы шрифта в проект и подключите через `next/font/local`. `next/font/google` при сборке скачивает шрифты с серверов Google - не используйте.
- Фото с сервера - `next/image` с `images.remotePatterns`: `14.design.htmlacademy.pro` для сервера академии и `{ protocol: 'http', hostname: 'localhost', port: '3000' }` для сервера курса.
- Токен: при входе Server Action получает токен от API и кладёт его в httpOnly-cookie; запросы к API с сервера отправляют его в заголовке `X-Token`.
- Документация: https://nextjs.org/docs (раздел App Router).
