import {expect, test, type Page} from '@playwright/test';

const FIRST_PORTION = 6;

function gridCards(page: Page) {
  return page.locator('.places-layout__list .places-grid .place-card');
}

async function scrollForNextPortion(page: Page, expectedAfter: number): Promise<void> {
  await page.locator('.places__sentinel').scrollIntoViewIfNeeded();
  await expect(gridCards(page)).toHaveCount(expectedAfter, {timeout: 10_000});
}

async function openMain(page: Page): Promise<void> {
  await page.goto('/');
  await expect(gridCards(page)).toHaveCount(FIRST_PORTION, {timeout: 10_000});
}

function scrollOffsetTo(page: Page, target: number): Promise<number> {
  return page.evaluate((offsetTarget) => Math.abs(window.scrollY - offsetTarget), target);
}

test.describe('KT3 @kt3', () => {
  test('H7: the list starts with one portion and grows by 6 to the whole city', async ({page}) => {
    await openMain(page);
    await expect(page.getByRole('heading', {name: '20 places to stay in Paris'})).toBeVisible();

    await scrollForNextPortion(page, 12);
    await scrollForNextPortion(page, 18);
    await scrollForNextPortion(page, 20);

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

    await gridCards(page).nth(14).scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(scrollBefore).toBeGreaterThan(0);

    const card = gridCards(page).nth(14).locator('.place-card__title a');
    const title = (await card.textContent()) ?? '';
    await card.click();
    await expect(page.getByRole('heading', {level: 1, name: title})).toBeVisible();

    await page.goBack();
    await expect(gridCards(page)).toHaveCount(20);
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

    await page.evaluate(() => {
      (window as unknown as {__gridProbe: Element | null}).__gridProbe =
        document.querySelector('.places-layout__list .places-grid');
    });

    await gridCards(page).first().locator('.place-card__title a').click();
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();

    await expect(gridCards(page).first()).toBeHidden();
    await expect(gridCards(page)).toHaveCount(12);
    await page.waitForTimeout(1_500);
    await expect(gridCards(page)).toHaveCount(12);

    await page.goBack();
    await expect(gridCards(page)).toHaveCount(12);
    const sameNodes = await page.evaluate(
      () =>
        document.querySelector('.places-layout__list .places-grid') ===
        (window as unknown as {__gridProbe: Element | null}).__gridProbe,
    );
    expect(sameNodes).toBe(true);
    expect(offersRequests).toHaveLength(1);
  });

  test('H11: the offline bar appears above the header and vanishes back online', async ({page}) => {
    await openMain(page);
    await expect(page.locator('.offline-bar')).toHaveCount(0);

    await page.context().setOffline(true);
    await expect(page.locator('.offline-bar')).toBeVisible();
    await expect(page.locator('.offline-bar')).toHaveText('No connection');

    await page.context().setOffline(false);
    await expect(page.locator('.offline-bar')).toHaveCount(0);
  });

  test('H11: an offer opened without network loads after the network returns', async ({page}) => {
    const detailRequests: string[] = [];
    page.on('request', (request) => {
      if (/\/six-cities\/offers\/[^/?]+$/.test(request.url())) {
        detailRequests.push(request.url());
      }
    });

    await openMain(page);
    const card = gridCards(page).first().locator('.place-card__title a');
    const title = (await card.textContent()) ?? '';

    await page.context().setOffline(true);
    await card.click();
    await expect(page.locator('.offline-bar')).toBeVisible();
    await page.waitForTimeout(1_500);

    await page.context().setOffline(false);
    await expect(page.getByRole('heading', {level: 1, name: title})).toBeVisible({timeout: 20_000});
    await expect(page.locator('.offline-bar')).toHaveCount(0);
    expect(detailRequests).toHaveLength(2);
  });
});

const MAP_API_PATTERN = '**/api-maps.yandex.ru/v3/**';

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
    YMapListener: FakeLayer,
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

    await expect
      .poll(() => mapMarkers(page).count(), {timeout: 10_000})
      .toBeGreaterThan(0);
    const markersBefore = await mapMarkers(page).count();
    expect(await mainMapEvents(page, 'create')).toHaveLength(1);

    await gridCards(page).first().locator('.place-card__title a').click();
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    await expect(mapMarkers(page)).toHaveCount(0, {timeout: 10_000});
    expect(await mainMapEvents(page, 'destroy')).toHaveLength(1);

    await page.waitForTimeout(1_500);
    expect(await mainMapEvents(page, 'create')).toHaveLength(1);
    expect(await mainMapEvents(page, 'update')).toHaveLength(0);

    await page.goBack();
    await expect(gridCards(page)).toHaveCount(FIRST_PORTION);
    await expect(mapMarkers(page)).toHaveCount(markersBefore, {timeout: 10_000});
    expect(await mainMapEvents(page, 'create')).toHaveLength(2);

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
