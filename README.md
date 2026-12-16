# Six Cities - КТ4 (этапы 10–11)

Учебный проект «Шесть городов»: React SPA на Vite, код организован по
Feature-Sliced Design. Реализованы маршрутизация, поиск и сортировка,
интерактивная карта, серверная загрузка данных, авторизация, избранное,
отзывы, оптимизация главной страницы и блок «Recently viewed». Данные
страницы предложения загружаются через `loader` React Router. Локальные
моки используются для демо-режима и браузерных тестов.

Общие параметры приложения: задержка поиска — **400 мс**, повтор загрузки
предложения — до **2 раз**, размер порции каталога — **6**, лимит блока
«Recently viewed» — **4**. Данные прежнего префикса `sc-charlie` переносятся
под `six-cities` при первом чтении; история просмотров мигрирует из
`sc-charlie-recent` в `six-cities-recent`. Требования курса — в
[docs/TASKS.md](docs/TASKS.md).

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

Слои по [feature-sliced.design/docs/reference/layers](https://feature-sliced.design/docs/reference/layers):
`app` -> `pages` -> `entities` -> `shared`. Пустые слои (`features`, `widgets`)
не заведены. Внешние импорты срезов - только через их публичный API
(`index.ts`, см. [Public API](https://feature-sliced.design/docs/reference/public-api)),
внутренние - относительные. Сущность `offer` берёт тип `Host` у сущности
`user` через cross-import API `@x` (узкий публичный API для соседнего среза).

```
src/
  app/                     слой приложения: композиция и подключение моков
    entrypoint/main.tsx    монтирование App в #root (createRoot)
    routes/routes.tsx     таблица маршрутов + guard-ы: /, /login, /favorites, /offer/:id, *
    routes/offer-loader.ts loader /offer/:id (M8): thunk-и Redux и отмена по request.signal
    store/                 Redux Toolkit: slices по предметным областям
    styles/main.css        общие стили вёрстки
    ui/                    App (RouterProvider), каркас страницы, шапка, подвал
  entities/
    offer/                 типы предложения/города/отзыва + карточка и общий список карточек
    user/                 типы Host/AuthInfo; @x/offer.ts - Host для сущности offer
  pages/
    main/ login/ favorites/ offer/ not-found/   страницы, каждая - срез FSD со своим index.ts
  hooks/                   хуки курса и их тесты
  shared/                  UI-кит, карта, брейкпоинты и параметры варианта
  mocks/                   данные демо-режима и браузерных тестов
  test/setup.ts            очистка DOM для Vitest
tests/e2e/                 браузерные проверки контрольных точек (Playwright)
public/img/                ассеты вёрстки + источники фото (SOURCES.md)
```

Моки лежат в `src/mocks/` (как требует ТЗ, TASKS.md этап 2) и подключаются
только слоем `app`: маршруты и каркас берут данные из моков и передают их
страницам через props. Срезы `pages`, `entities` и `shared` про источники
данных не знают и `src/mocks` не импортируют - их тест-данные объявлены
рядом с тестами и повторяют выборку моков.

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

Отдельная demo-сборка (без настоящих учётных данных - это просто
мок-статус, **не** механизм безопасности): показывает, как выглядит
приложение для авторизованного пользователя - шапка с email и числом
избранного, открытые `/favorites` и форму отзыва, редирект с `/login` на `/`.
Флаг **встраивается при сборке**: `vite build` подставляет его значение в
бандл, поэтому переключить режим, не пересобрав проект, нельзя, а сам флаг
ничего не защищает - это переключатель мок-состояния.

```bash
npm run build                                     # гостевая сборка
VITE_SIX_CITIES_MOCK_AUTH=1 npm run build         # demo-сборка
npm run preview -- --host 127.0.0.1 --port 3100   # раздача той, что собрана
```

Вернуться к гостевому режиму - пересобрать без переменной.

## Проверки

```bash
npm run lint          # ESLint: правила курса + react-hooks/exhaustive-deps
npm run typecheck     # TypeScript 7 (tsgo): node_modules/typescript7/bin/tsc -p .
npm test              # Vitest: хуки, Redux, форма, компоненты и маршруты
```

Юнит-тесты маршрутов (`src/app/routes/routes.test.tsx`) гоняют рабочую
таблицу маршрутов через `createMemoryRouter` в обоих режимах: гостевом и
demo (env подменяется `vi.stubEnv` и восстанавливается после теста).
Сценарии H10 (лимит, порядок, миграция «Recently viewed») и M8 (`loader`,
отмена, 404, ошибки секций, один `revalidate` после offline → online)
покрыты тестами хука, главной и маршрутов.

Браузерные проверки гоняются против production-сервера `vite preview`
(конфиг его не поднимает сам):

```bash
# один раз; PLAYWRIGHT_BROWSERS_PATH обязателен: он кладёт браузер в каталог
# проекта .playwright-browsers/, где его затем ищет `npm run test:e2e`
# (тот же путь по умолчанию задан в playwright.config.ts). Без переменной
# браузер уйдёт в системный кэш, и тесты его не найдут.
PLAYWRIGHT_BROWSERS_PATH="$PWD/.playwright-browsers" npm exec -- playwright install chromium

VITE_YANDEX_MAPS_KEY= VITE_SIX_CITIES_MOCK_AUTH=0 npm run build
npm run preview -- --host 127.0.0.1 --port 3100
npm run test:e2e -- --grep '@guest|@kt2-no-key'

VITE_YANDEX_MAPS_KEY=kt2-mock VITE_SIX_CITIES_MOCK_AUTH=0 npm run build
npm run preview -- --host 127.0.0.1 --port 3100
npm run test:e2e -- --grep @kt2-map-mock   # запросы к API перехватываются тестом

VITE_YANDEX_MAPS_KEY= VITE_SIX_CITIES_MOCK_AUTH=1 npm run build
npm run preview -- --host 127.0.0.1 --port 3100
npm run test:e2e -- --grep @demo          # demo-сборка

# штатная сборка (живой сервер только на чтение): Recently viewed (H10)
# и loader/revalidation предложения (M8)
npm run build
npm run preview -- --host 127.0.0.1 --port 3100
npm run test:e2e -- --grep @kt4
```

Перед каждой серией останавливайте предыдущий `vite preview` (Ctrl+C):
порт 3100 один, а флаг при `preview` уже вшит в собранный JS - серию
отличает только пересборка `dist/`.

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

## Границы КТ4

Реализовано (этапы 10–11):

- Недавно просмотренные: под списком главной появляется блок «Recently
  viewed» — до 4 последних открытых предложений, новые сверху, без дублей.
  История хранит ID в `localStorage` под ключом `six-cities-recent` (старый
  `sc-charlie-recent` мигрирует через `usePersistentState`), переживает
  перезагрузку и смену города; карточки и закладка работают на общих
  механизмах избранного.
- Страница предложения получает данные через `loader` React Router 8:
  запросы предложения, соседей и отзывов отменяются по `request.signal`
  при уходе или смене предложения. Прямая загрузка показывает
  `HydrateFallback`, переход между предложениями — индикатор
  `useNavigation`, 404 и сетевые ошибки — `errorElement` с повтором.
  Форма отзыва и избранное остаются на Redux.
- При потере сети появляется плашка «Нет соединения». После возвращения
  сети упавший запрос предложения (включая ошибку отдельной секции) один раз
  повторяется через `useRevalidator().revalidate()`, без циклов и дублей.
  Повтор срабатывает и для отложенного перехода, и после первого запуска
  в offline.
- Тесты покрывают лимит, дедупликацию, порядок, миграцию и синхронизацию
  «Recently viewed», отмену и гонки `loader`, 404, ошибки секций и
  ровно один повтор после offline → online; браузерная серия — `@kt4`.

Страницы, гостевые ограничения, поиск, порции, `<Activity>` и
профилирование сохранены из КТ3. Полный финальный аудит всех экранов и
бонус N1 (страница предложения на Next.js 16) не входят в эту контрольную
точку.

Сигнатуры хуков и обработанные граничные случаи — в [каталоге хуков](src/hooks/README.md).
