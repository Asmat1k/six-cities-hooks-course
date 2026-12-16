import {expect, test, type Page} from '@playwright/test';

// Браузерные проверки КТ3 (этап 9): подгрузка порциями и возврат (H7),
// плашка сети и повтор запроса (H11), Activity без размонтирования (M6).
//
//   npm run build           (штатная сборка, VITE_API_URL по умолчанию -
//                            учебный сервер академии)
//   npm run preview -- --host 127.0.0.1 --port 3100
//   # в штатной сборке КАРТЫ нет, поэтому @kt3-map из неё исключаем:
//   PW_NO_PROXY=1 npm run test:e2e -- --grep @kt3 --grep-invert @kt3-map
//
// Отдельный режим для карты (M6: скрытая главная останавливает эффекты
// H5 - маркеры уничтожены и воссозданы после Back):
//
//   VITE_YANDEX_MAPS_KEY=kt2-mock npm run build
//   npm run preview -- --host 127.0.0.1 --port 3100
//   PW_NO_PROXY=1 npm run test:e2e -- --grep @kt3-map
//
// Данные живые: по 20 предложений на город, порция (H7) - 6 карточек,
// значит список растёт 6 -> 12 -> 18 -> 20, а после последней порции
// детектора в DOM нет. Сеть переключается настоящим режимом offline
// браузера (context.setOffline), а не заглушкой.

const FIRST_PORTION = 6;

// Карточки основного списка главной. Скоуп обязателен: страница предложения
// тоже рисует сетку «near-places» с классом `.places-grid`, и без
// `.places-layout__list` селектор смешал бы скрытый список с соседями.
function gridCards(page: Page) {
  return page.locator('.places-layout__list .places-grid .place-card');
}

// Скролл к детектору -> следующая порция. Проверяем именно новое число
// карточек: IntersectionObserver (rootMargin 400px) обязан сработать сам.
async function scrollForNextPortion(page: Page, expectedAfter: number): Promise<void> {
  await page.locator('.places__sentinel').scrollIntoViewIfNeeded();
  await expect(gridCards(page)).toHaveCount(expectedAfter, {timeout: 10_000});
}

async function openMain(page: Page): Promise<void> {
  await page.goto('/');
  await expect(gridCards(page)).toHaveCount(FIRST_PORTION, {timeout: 10_000});
}

// |scrollY - снимок| прямо в странице: модульная функция, чтобы не
// наращивать вложенность колбэков в тесте.
function scrollOffsetTo(page: Page, target: number): Promise<number> {
  return page.evaluate((offsetTarget) => Math.abs(window.scrollY - offsetTarget), target);
}

test.describe('KT3 @kt3', () => {
  test('H7: the list starts with one portion and grows by 6 to the whole city', async ({page}) => {
    await openMain(page);
    await expect(page.getByRole('heading', {name: '20 places to stay in Paris'})).toBeVisible();

    // Порция 6 (H7): 6 -> 12 -> 18 -> 20.
    await scrollForNextPortion(page, 12);
    await scrollForNextPortion(page, 18);
    await scrollForNextPortion(page, 20);

    // Остатка нет: детектор убран, прокрутка «в пол» новых карточек не даёт.
    await expect(page.locator('.places__sentinel')).toHaveCount(0);
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await expect(gridCards(page)).toHaveCount(20);
  });

  test('H7: city switch restarts paging from the first portion', async ({page}) => {
    await openMain(page);
    await scrollForNextPortion(page, 12);

    await page.getByRole('button', {name: 'Amsterdam', exact: true}).click();
    await expect(page.getByRole('heading', {name: '20 places to stay in Amsterdam'})).toBeVisible();
    await expect(gridCards(page)).toHaveCount(FIRST_PORTION);
  });

  test('H7: opening an offer and Back restores portions and the scroll position', async ({page}) => {
    await openMain(page);
    await scrollForNextPortion(page, 12);
    await scrollForNextPortion(page, 18);
    await scrollForNextPortion(page, 20);

    // Прокручиваем к середине второго десятка и запоминаем позицию.
    await gridCards(page).nth(14).scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(scrollBefore).toBeGreaterThan(0);

    const card = gridCards(page).nth(14).locator('.place-card__title a');
    const title = (await card.textContent()) ?? '';
    await card.click();
    await expect(page.getByRole('heading', {level: 1, name: title})).toBeVisible();

    await page.goBack();
    await expect(gridCards(page)).toHaveCount(20);
    // Снимок применяется, когда список готов: позиция возвращается к той же.
    await expect.poll(() => scrollOffsetTo(page, scrollBefore), {timeout: 10_000}).toBeLessThanOrEqual(4);
  });

  test('M6: the main page hides as the same nodes, effects stop, nothing refetches', async ({page}) => {
    const offersRequests: string[] = [];
    page.on('request', (request) => {
      if (/\/six-cities\/offers($|\?)/.test(request.url())) {
        offersRequests.push(request.url());
      }
    });

    await openMain(page);
    await scrollForNextPortion(page, 12);

    // Маркер узлов: тот же ли Grid после возврата (SPA, без перезагрузки).
    await page.evaluate(() => {
      (window as unknown as {__gridProbe: Element | null}).__gridProbe =
        document.querySelector('.places-layout__list .places-grid');
    });

    await gridCards(page).first().locator('.place-card__title a').click();
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();

    // Главная скрыта, но живёт в DOM: сетка невидима и НЕ догружается,
    // IntersectionObserver скрытого дерева не срабатывает.
    await expect(gridCards(page).first()).toBeHidden();
    await expect(gridCards(page)).toHaveCount(12);
    await page.waitForTimeout(1_500);
    await expect(gridCards(page)).toHaveCount(12);
    // (снимок состояния главной на месте: тот же скролл вернём ниже)

    await page.goBack();
    await expect(gridCards(page)).toHaveCount(12);
    const sameNodes = await page.evaluate(
      () =>
        document.querySelector('.places-layout__list .places-grid') ===
        (window as unknown as {__gridProbe: Element | null}).__gridProbe,
    );
    expect(sameNodes).toBe(true);
    // Каталог не перечитывался: поход на offer и возврат к главной - один
    // запрос на всё время сценария (главная не перемонтировалась).
    expect(offersRequests).toHaveLength(1);
  });

  test('H11: the offline bar appears above the header and vanishes back online', async ({page}) => {
    await openMain(page);
    await expect(page.locator('.offline-bar')).toHaveCount(0);

    await page.context().setOffline(true);
    await expect(page.locator('.offline-bar')).toBeVisible();
    await expect(page.locator('.offline-bar')).toHaveText('Нет соединения');

    await page.context().setOffline(false);
    await expect(page.locator('.offline-bar')).toHaveCount(0);
  });

  test('H11: an offer opened without network loads after the network returns', async ({page}) => {
    const detailRequests: string[] = [];
    page.on('request', (request) => {
      // Базовый запрос деталей: /offers/<id> (nearby и comments отсечены якорем).
      if (/\/six-cities\/offers\/[^/?]+$/.test(request.url())) {
        detailRequests.push(request.url());
      }
    });

    await openMain(page);
    const card = gridCards(page).first().locator('.place-card__title a');
    const title = (await card.textContent()) ?? '';

    // Уход в офлайн и открытие ЕЩЁ НЕ загруженного предложения: запрос
    // падает, автоповтор вслепую не жжёт попытки - ждёт сеть.
    await page.context().setOffline(true);
    await card.click();
    await expect(page.locator('.offline-bar')).toBeVisible();
    await page.waitForTimeout(1_500);

    // Сеть вернулась: ровно один повтор актуального id и экран предложения.
    await page.context().setOffline(false);
    await expect(page.getByRole('heading', {level: 1, name: title})).toBeVisible({timeout: 20_000});
    await expect(page.locator('.offline-bar')).toHaveCount(0);
    // Первая попытка (упавшая) + ровно один повтор после возврата сети.
    expect(detailRequests).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// @kt3-map - сборка VITE_YANDEX_MAPS_KEY=kt2-mock: запрос к API v3
// перехватывается локальной заглушкой (ключ не уходит в сеть), /offers -
// живой сервер. Проверяет остановку эффектов карты при скрытии главной
// (M6): activity-pause уничтожает карту H5, возврат воссоздаёт её.
// ---------------------------------------------------------------------------

const MAP_API_PATTERN = '**/api-maps.yandex.ru/v3/**';

// Заглушка - сжатый аналог из kt2.spec.ts (дублирую, чтобы не трогать
// пройденную сюиту kt2) с двумя отличиями: журнал пишется в
// window.__kt3MapLog, каждый create помечает владельца (класс родителя
// контейнера - на странице предложения живёт своя карта), а destroy
// снимает DOM-узлы маркеров: в настоящем ymaps3 элементы маркеров
// принадлежат карте и исчезают вместе с ней.

interface Kt3MapEvent {
  type: string;
  owner?: string;
}

const MAP_STUB_SCRIPT = `
(function () {
  const log = [];
  Object.defineProperty(window, '__kt3MapLog', {value: log});

  class FakeLayer {
    constructor() { this.children = []; }
    addChild(child) { this.children.push(child); }
    removeChild(child) { this.children = this.children.filter((item) => item !== child); }
  }

  class FakeMarker {
    constructor(props, element) {
      this.props = props;
      this.element = element;
    }
  }

  class FakeMap {
    constructor(container, props) {
      this.container = container;
      this.owner = container.parentElement ? container.parentElement.className : '';
      this.children = [];
      log.push({
        type: 'create',
        owner: this.owner,
        center: props.location.center,
        zoom: props.location.zoom,
      });
    }
    update() { log.push({type: 'update', owner: this.owner}); }
    addChild(child) {
      this.children.push(child);
      if (child && child.element) { this.container.appendChild(child.element); }
    }
    removeChild(child) {
      this.children = this.children.filter((item) => item !== child);
      if (child && child.element) { child.element.remove(); }
    }
    destroy() {
      for (const child of this.children) {
        if (child && child.element) { child.element.remove(); }
      }
      this.children = [];
      log.push({type: 'destroy', owner: this.owner});
    }
  }

  window.ymaps3 = {
    ready: Promise.resolve(),
    YMap: FakeMap,
    YMapDefaultSchemeLayer: FakeLayer,
    YMapDefaultFeaturesLayer: FakeLayer,
    YMapMarker: FakeMarker,
  };
})();
`;

function mapMarkers(page: Page) {
  return page.locator('.places-layout__map .marker');
}

async function mainMapEvents(page: Page, type: string): Promise<Kt3MapEvent[]> {
  const log: Kt3MapEvent[] = await page.evaluate(
    () => (window as unknown as {__kt3MapLog?: Kt3MapEvent[]}).__kt3MapLog ?? [],
  );
  return log.filter(
    (event) => event.type === type && (event.owner ?? '').includes('places-layout__map'),
  );
}

test.describe('KT3 map @kt3-map', () => {
  test.beforeEach(async ({page}) => {
    await page.route(MAP_API_PATTERN, (route) =>
      route.fulfill({contentType: 'application/javascript', body: MAP_STUB_SCRIPT}),
    );
  });

  test('M6: hiding the main destroys the map effects; Back recreates them', async ({page}) => {
    await page.setViewportSize({width: 1280, height: 800});
    await openMain(page);

    // Карта на главной живая: маркеры всех предложений города.
    await expect
      .poll(() => mapMarkers(page).count(), {timeout: 10_000})
      .toBeGreaterThan(0);
    const markersBefore = await mapMarkers(page).count();
    expect(await mainMapEvents(page, 'create')).toHaveLength(1);

    await gridCards(page).first().locator('.place-card__title a').click();
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    // Сетка главной скрыта (DOM живёт) - но карта уничтожена очисткой
    // эффекта: под скрытым .places-layout__map не осталось маркеров.
    await expect(mapMarkers(page)).toHaveCount(0, {timeout: 10_000});
    expect(await mainMapEvents(page, 'destroy')).toHaveLength(1);

    // Пока главная скрыта, её эффекты не работают: ни новой карты,
    // ни движений центра.
    await page.waitForTimeout(1_500);
    expect(await mainMapEvents(page, 'create')).toHaveLength(1);
    expect(await mainMapEvents(page, 'update')).toHaveLength(0);

    await page.goBack();
    await expect(gridCards(page)).toHaveCount(FIRST_PORTION);
    await expect(mapMarkers(page)).toHaveCount(markersBefore, {timeout: 10_000});
    expect(await mainMapEvents(page, 'create')).toHaveLength(2);

    // Замечание reviewer #20 (подсветка, use-yandex-map.ts:211–215): после
    // пересоздания карты эффект подсветки обязан лечь на НОВЫЕ элементы.
    // Временный hover при уходе снимается честно (курсор не над скрытой
    // карточкой), поэтому проверяем новый цикл: отвели курсор, навели на
    // первую карточку - активен ровно маркер этого же id из свежей генерации.
    const firstCard = gridCards(page).first();
    const firstHref = await firstCard
      .locator('.place-card__title a')
      .getAttribute('href');
    const firstOfferId = (firstHref ?? '').split('/').pop();
    await page.mouse.move(5, 5);
    await firstCard.hover();
    await expect(page.locator('.places-layout__map .marker--active')).toHaveCount(1);
    await expect(page.locator('.places-layout__map .marker--active')).toHaveAttribute(
      'data-offer-id',
      firstOfferId ?? '',
    );
  });
});
