# Хуки курса

[Параметры](../shared/config/variant/variant.ts) общие для всех экранов. Ссылки ведут к коду и тестам.

| Хук | Сигнатура и результат | Поведение на границах |
|---|---|---|
| [H1 `useDebouncedValue`](../shared/lib/use-debounced-value/) | `(value: T, delay: number) => T` | Через 400 мс после последнего изменения возвращает новое значение. При размонтировании отменяет таймер. |
| [H1 `useDebouncedCallback`](../shared/lib/use-debounced-callback/) | `(fn: (...args: A) => void, delay: number) => DebouncedCallback<A>` с методами `cancel()` и `flush()` | Вызывает последнюю версию функции. `flush` сразу передаёт ей последние аргументы, `cancel` отменяет вызов. |
| [H2 `useOfferLoader`](../pages/offer/model/use-offer-loader/) | `(offerId: string) => { status, offer, nearby, nearbyStatus, reviews, reviewsStatus, error, retry }` | Смена ID отменяет запросы. Хук повторяет сетевые ошибки и 5xx до двух раз, пропускает 4xx и ждёт восстановления сети в офлайне. |
| [H3 `useOutsideClick`](../shared/lib/use-outside-click/) | `(ref, handler, isActive) => void` | Слушает `mousedown` только при открытом меню. Игнорирует нажатия внутри и использует актуальный обработчик. |
| [H3 `useKeydown`](../shared/lib/use-keydown/) | `(key, handler, isActive) => void` | Смена клавиши обновляет подписку. Смена обработчика её сохраняет. Закрытие меню снимает подписку. |
| [H4 `useUrlState`](../shared/lib/use-url-state/) | `(name, defaultValue, parse) => [value, setter]` | Парсер отвечает за значение по умолчанию. Запись сохраняет соседние параметры, `undefined` удаляет текущий, `replace` заменяет запись истории. |
| [H5 `useYandexMap`](../shared/lib/use-yandex-map/) | `(containerRef, city, offers, activeOfferId) => 'no-key' \| 'loading' \| 'ready' \| 'error'` | Без ключа пропускает загрузку. Карты используют общий скрипт. Смена города обновляет центр, смена списка обновляет маркеры. При размонтировании вызывает `destroy`. |
| [H6 `usePersistentState<T>`](../shared/lib/use-persistent-state/) | `(key, initialValue, validate) => [value, setValue, remove]` | При ошибке записи хранит значение в памяти. Проверяет формат, переносит старые ключи после успешной записи и синхронизирует вкладки. |
| [H7 `usePagedList<T>`](../shared/lib/use-paged-list/) | `(items: readonly T[], pageSize: number, options: {resetKey: string, initialPortions?: number}) => { visibleItems, hasMore, portionsCount, observeSentinel}` | Смена `resetKey` сбрасывает порции, добавление в избранное их сохраняет. Хук игнорирует отложенные события старого наблюдателя. |
| [H7 `useScrollRestoration`](../shared/lib/use-scroll-restoration/) | `(snapshot: {portionsCount: number, scrollY: number} \| null, isContentReady: boolean) => void` | Восстанавливает прокрутку один раз, когда список готов. Без снимка пропускает восстановление. |
| [H8 `useReviewForm`](../pages/offer/model/use-review-form/) | `(offerId, submitReview?) => { rating, text, status, error, isValid, setRating, setText, submit }`, `submit(): Promise<boolean>` | После `trim()` допускает 50–300 символов и оценку 1–5. Блокирует повторную отправку. При ошибке сохраняет черновик, при успехе удаляет. |
| [H9 `useOptimisticFavorite`](../features/toggle-favorite/model/use-optimistic-favorite/) | `(offerId, isFavorite) => { isFavorite, isPending, toggle }` | Гость попадает на страницу входа. Для одного ID запросы идут по очереди. При ошибке откатываются значок, список и счётчик. |
| [H10 `useRecentlyViewed`](../entities/offer/model/use-recently-viewed/) | `() => { recentIds: string[], addRecentlyViewed(offerId: string): void }` | Хранит до четырёх разных ID в `six-cities-recent`. Повторный просмотр переносит ID в начало. Игнорирует пустой ID. |
| [H11 `useOnlineStatus`](../shared/lib/use-online-status/) | `() => boolean` | Читает `navigator.onLine`, подписывается на `online` и `offline`. При размонтировании снимает обе подписки. На сервере возвращает `true`. |
| [H12 `useMediaQuery`](../shared/lib/use-media-query/) | `(query: string) => boolean` | Сразу читает `matchMedia(query).matches`. При смене запроса отписывается от старого. На сервере возвращает `false`. |

После M8 страницу предложения загружает [loader](../app/routes/offer-loader.ts). Хук H2 остался для сравнения и тестов. При восстановлении сети маршрут вызывает `revalidate()`.
