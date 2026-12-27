# Six Cities

Поиск жилья в шести городах. На главной можно выбрать город, найти жильё по названию и отсортировать предложения. На странице жилья видны десять последних отзывов и три соседних предложения. После входа можно оставить отзыв и добавить жильё в избранное.

[Задание](docs/TASKS.md) · [Хуки](src/hooks/README.md) · [Журнал](JOURNAL.md) · [Вопросы](QUESTIONS.md) · [Замеры React](PERF.md)

## Скриншоты

На снимках в Firefox показаны предложения в Париже с сервера HTML Academy и Яндекс Карты. На телефоне выбран режим Map. Нажмите на снимок, чтобы открыть его в полном размере.

| Страница | Телефон, 375 px | Планшет, 768 px |
|---|---|---|
| Главная | [<img src="docs/screens/main-phone.jpg" width="100" alt="Главная на телефоне">](docs/screens/main-phone.jpg) | [<img src="docs/screens/main-tablet.jpg" width="190" alt="Главная на планшете">](docs/screens/main-tablet.jpg) |
| Предложение | [<img src="docs/screens/offer-phone.jpg" width="100" alt="Предложение на телефоне">](docs/screens/offer-phone.jpg) | [<img src="docs/screens/offer-tablet.jpg" width="190" alt="Предложение на планшете">](docs/screens/offer-tablet.jpg) |

Снимки React DevTools Profiler — [без оптимизаций](docs/screens/profiler-a.png), [с ручной мемоизацией](docs/screens/profiler-b.png) и [с React Compiler](docs/screens/profiler-c.png).

## Покрытие хуков

На Node.js 24.22.1 прошли 352 теста в 38 файлах. Vitest собирает покрытие файлов `src/**/use-*.{ts,tsx}` во всех слоях FSD.

| Выражения | Ветки | Функции | Строки |
|---:|---:|---:|---:|
| 96,82 % | 94,87 % | 97,76 % | 97,09 % |

`npm run test:coverage` создаёт отчёт `coverage/index.html`. Если покрытие строк или веток опустится ниже 90 %, команда завершится с ошибкой.

Поиск срабатывает через 400 мс. Каталог выдаёт по 6 карточек, история хранит 4 последних предложения. Хук H2 делает до двух автоматических повторов. В рабочем маршруте M8 запрос повторяется по кнопке Try again или при восстановлении сети.

## Стек

| Инструмент | Версия | Назначение |
|------------|---------|------------|
| React | 19.3 | UI, нативный `<title>` в компонентах страниц (M4) |
| Vite + @vitejs/plugin-react | 8.3 / 6.3 | сборка SPA, dev-сервер, `vite preview` |
| React Router | 8.5 (пакет `react-router`, без `react-router-dom`) | маршрутизация в Data Mode: `createBrowserRouter` + `RouterProvider` |
| Redux Toolkit + React Redux | 2.15 / 9.3 | состояние города и предложений |
| TypeScript | 7.0 (`typescript7`) - проверка типов; пакет `typescript` = `@typescript/typescript6` 6.0 для ESLint | по [docs/SETUP.md](docs/SETUP.md), раздел 0.1: `typescript-eslint` пока не поддерживает API TS 7 |
| ESLint | 10 + `eslint-config-htmlacademy` 11 + `eslint-plugin-react-hooks` 7 | правила курса (Next.js и его плагин удалены) |
| Vitest + React Testing Library + jsdom | 5 / 16 / 31 | юнит-тесты компонентов и маршрутов |
| Playwright (Chromium) | 1.65 | браузерные проверки production-сборки |

Node.js 24 (см. `.nvmrc`): `nvm use`.

## Структура (Feature-Sliced Design)

**Небольшое отклонение от ТЗ, архитектура - FSD**

Слои по [feature-sliced.design/docs/reference/layers](https://feature-sliced.design/docs/reference/layers):
`app` -> `pages` -> `widgets` -> `features` -> `entities` -> `shared`. Внешние импорты срезов - только через их публичный API
(`index.ts`, см. [Public API](https://feature-sliced.design/docs/reference/public-api)),
внутренние - относительные. Сущность `offer` берёт тип `Host` у сущности
`user` через cross-import API `@x` (узкий публичный API для соседнего среза).

```
src/
  app/                     слой приложения: композиция и подключение Redux
    entrypoint/main.tsx    монтирование App в #root (createRoot)
    routes/routes.tsx     таблица маршрутов + guard-ы: /, /login, /favorites, /offer/:id, *
    routes/offer-loader.ts loader /offer/:id (M8): thunk-и Redux и отмена по request.signal
    store/                 сборка Redux-стора и типизированные хуки
    styles/main.scss        общие стили вёрстки
    ui/                    App (RouterProvider), каркас страницы, шапка, подвал
  widgets/offer-list/      карточка предложения и список карточек
  features/toggle-favorite/ оптимистичное изменение избранного
  entities/
    city/                  выбор города
    offer/                 модели каталога, избранного и предложения
    user/                 авторизация, типы Host/AuthInfo; @x/offer.ts - Host для сущности offer
  pages/
    main/ login/ favorites/ offer/ not-found/   страницы, каждая - срез FSD со своим index.ts
  shared/                  UI-кит, карта, брейкпоинты и параметры варианта
  mocks/                   фикстуры юнит- и браузерных тестов (сервер подменяется)
  test/setup.ts            очистка DOM для Vitest
tests/e2e/                 браузерные проверки контрольных точек (Playwright)
public/img/                ассеты вёрстки + источники фото (SOURCES.md)
```

Моки лежат в `src/mocks/` (как требует ТЗ, TASKS.md этап 2) и служат данными
только для тестов: юнит-тесты подменяют сервер `axios-mock-adapter`, браузерные
спеки отдают те же фикстуры через перехват `page.route`. Само приложение в
production-сборке всегда говорит с настоящим API - demo-флага сборки больше нет.
Срезы `pages`, `entities` и `shared` про источники данных не знают и `src/mocks`
не импортируют - их тест-данные объявлены рядом с тестами и повторяют выборку
моков.

## Запуск

```bash
npm ci
npm run dev            # разработка (vite), http://localhost:5173
npm run build          # проверка типов (TS 7) + production-сборка в dist/
npm run preview        # раздача собранного dist/ (vite preview)
npm start              # то же, что npm run dev
```

Для живой карты скопируйте [.env.example](.env.example) в `.env.local`
и задайте `VITE_YANDEX_MAPS_KEY`. Перезапустите dev-сервер или пересоберите
приложение. Без ключа остальной интерфейс работает, а вместо карты
показывается сообщение. Не добавляйте `.env.local` в Git.

SPA использует history-навигацию, поэтому production-раздача должна
отдавать `dist/index.html` на любой вложенный адрес (SPA fallback).
`vite preview` делает это сам; собственный nginx настраивается правилом
`try_files $uri /index.html;`.

Раньше был отдельный demo-флаг сборки (`VITE_SIX_CITIES_MOCK_AUTH`) для
демонстрации авторизованного состояния. Он удалён: приложение в любой сборке
работает только с настоящим API, а «демо» теперь живёт в тестах - браузерные
спеки сами подсовывают мок-сессию и данные через `page.route`, без
пересборки и без состояния в бандле.

## Проверки

```bash
npm run lint          # ESLint: правила курса + react-hooks/exhaustive-deps
npm run typecheck     # TypeScript 7 (tsgo): node_modules/typescript7/bin/tsc -p .
npm test              # Vitest: хуки, Redux, форма, компоненты и маршруты
```

Юнит-тесты маршрутов (`src/app/routes/routes.test.tsx`) гоняют рабочую
таблицу маршрутов через `createMemoryRouter` в режимах гостя, вошедшего
(token + `GET /login` 200 через `axios-mock-adapter`) и протухшего токена
(`GET /login` 401). Сценарии H10 (лимит, порядок, миграция «Recently viewed»)
и M8 (`loader`, отмена, 404, ошибки секций, один `revalidate` после
offline → online) покрыты тестами хука, главной и маршрутов.

Браузерные проверки гоняются против production-сервера `vite preview`
(конфиг его не поднимает сам):

```bash
# один раз; PLAYWRIGHT_BROWSERS_PATH обязателен: он кладёт браузер в каталог
# проекта .playwright-browsers/, где его затем ищет `npm run test:e2e`
# (тот же путь по умолчанию задан в playwright.config.ts). Без переменной
# браузер уйдёт в системный кэш, и тесты его не найдут.
PLAYWRIGHT_BROWSERS_PATH="$PWD/.playwright-browsers" npm exec -- playwright install chromium

VITE_YANDEX_MAPS_KEY= npm run build
npm run preview -- --host 127.0.0.1 --port 3100
npm run test:e2e -- --grep '@guest|@demo|@kt2-no-key'
# @demo использует ту же сборку: тест сеет mock-токен в localStorage и
# перехватывает GET /login, отдельной demo-сборки больше нет

VITE_YANDEX_MAPS_KEY=kt2-mock npm run build
npm run preview -- --host 127.0.0.1 --port 3100
npm run test:e2e -- --grep @kt2-map-mock   # API карт перехватывает тест

# штатная сборка (живой сервер только на чтение): Recently viewed (H10)
# и loader/revalidation предложения (M8)
npm run build
npm run preview -- --host 127.0.0.1 --port 3100
npm run test:e2e -- --grep @kt4
```

Перед каждой серией останавливайте предыдущий `vite preview` (Ctrl+C):
порт 3100 один, а `VITE_YANDEX_MAPS_KEY` вшит в собранный JS - серию
отличает только пересборка `dist/` (demo-режим собирается из той же, что и
гость).

Гостевая и demo-серии проверяют применимые страницы на ширинах 320, 375, 768, 1024,
1280 и 1440: заголовок вкладки, отсутствие горизонтального скролла, битых
картинок и ошибок в консоли. Прямое открытие и `reload()` проверяются для
существующего `/offer/1` и вложенных 404 в обеих сериях; для гостя
`/favorites` проверяется вплоть до того, что блок «Saved listing» ни разу
не появляется в DOM. Контрольные скриншоты (375/768/1440) кладутся в
`test-results/screenshots/<серия>/` - сверяйте их с
[docs/markup/SCREENS.md](docs/markup/SCREENS.md).

Ожидаемое поведение маршрутов в SPA (серверных HTTP-статусов нет):
`/`, `/login`, `/offer/:id` с существующим ID - свои страницы; `/favorites` для гостя -
редирект на `/login` без разметки списка; `/login` для demo-пользователя -
редирект на `/`; `/offer/<неизвестный id>`, `/offer`, любой другой адрес -
экран 404 (URL не меняется).

## Загрузка и история просмотров

Маршрут `/offer/:id` загружает жильё, соседние предложения и отзывы параллельно. При смене страницы `request.signal` отменяет запросы. Ошибка отдельной секции оставляет остальные данные на экране.

После успешной загрузки ID попадает в начало списка `six-cities-recent` без дублей. Старую историю из `sc-charlie-recent` хук переносит при первом чтении.
