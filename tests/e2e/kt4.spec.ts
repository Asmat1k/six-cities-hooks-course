import {expect, test, type Page} from '@playwright/test';

// Браузерные проверки KT-4 (этап 11): H10 «Recently viewed» и M8 (loader,
// отмена, revalidation после offline).
//
//   npm run build           (штатная сборка, VITE_API_URL по умолчанию -
//                            учебный сервер академии)
//   npm run preview -- --host 127.0.0.1 --port 3100
//   PW_NO_PROXY=1 npm run test:e2e -- --grep @kt4
//
// Данные живые (только чтение: GET offers / offer / nearby / comments -
// в общую базу не пишем, избранное и отзывы в этих сценариях не отправляем).
// Сеть переключается настоящим режимом offline (context.setOffline), счёт
// запросов - по сетевым событиям страницы: после offline -> online обязан
// произойти ровно один повтор целевого предложения (useRevalidator), а
// экран 404 и здоровый маршрут повторных запросов не генерируют.

const RECENT_KEY = 'six-cities-recent';

function gridCards(page: Page) {
  return page.locator('.places-layout__list .places-grid .place-card');
}

function recentSection(page: Page) {
  return page.getByRole('region', {name: 'Recently viewed'});
}

async function openMain(page: Page): Promise<void> {
  await page.goto('/');
  await expect(gridCards(page)).toHaveCount(6, {timeout: 10_000});
}

async function titlesInSection(page: Page): Promise<string[]> {
  return recentSection(page)
    .locator('.place-card__title')
    .allTextContents()
    .then((items) => items.map((text) => text.trim()));
}

// Переключение настоящего offline контекста страницы.
async function setPageOffline(page: Page, offline: boolean): Promise<void> {
  await page.context().setOffline(offline);
}

async function cardTitles(page: Page): Promise<string[]> {
  return gridCards(page)
    .locator('.place-card__title')
    .allTextContents()
    .then((items) => items.map((text) => text.trim()));
}

// Открыть карточку и вернуться «назад»: список восстанавливает СВОЮ
// порцию (H7), поэтому ожидаемое число карточек передаётся, а не 6.
async function visitCard(page: Page, index: number): Promise<string> {
  const before = await cardTitles(page);
  const title = before[index];

  await gridCards(page).nth(index).locator('.place-card__title a').click();
  await expect(page.getByRole('heading', {level: 1, name: title})).toBeVisible({timeout: 10_000});
  await page.goBack();
  // Возврат (H7) держит ту же выдачу: хвост мог догрузиться порцией,
  // поэтому сверяем префикс, а не точное число карточек.
  await expect
    .poll(async () => (await cardTitles(page)).slice(0, before.length), {timeout: 10_000})
    .toEqual(before);

  return title;
}

test.describe('KT-4 recently viewed @kt4', () => {
  test('H10: shown offers appear below the list, newest-first, unique, capped', async ({page}) => {
    await openMain(page);
    // Пустая история - блока нет даже при непустом каталоге.
    await expect(gridCards(page).first()).toBeVisible({timeout: 10_000});
    await expect(recentSection(page)).toHaveCount(0);

    const first = await visitCard(page, 0);
    const second = await visitCard(page, 1);
    const third = await visitCard(page, 2);

    await expect(recentSection(page).locator('.place-card')).toHaveCount(3);
    expect(await titlesInSection(page)).toEqual([third, second, first]);

    // Повторный показ: без дубля, поднимается наверх.
    await gridCards(page).nth(1).locator('.place-card__title a').click();
    await expect(page.getByRole('heading', {level: 1, name: second})).toBeVisible();
    await page.goBack();
    expect(await titlesInSection(page)).toEqual([second, third, first]);

    // Порядок = ID newest-first в localStorage; ссылки карточек живые.
    const stored = await page.evaluate<string[], string>(
      (key) => JSON.parse(localStorage.getItem(key) ?? 'null') as string[],
      RECENT_KEY,
    );

    expect(stored).toHaveLength(3);
    expect(stored[0]).not.toBe(stored[1]);

    const href = await recentSection(page).locator('.place-card__title a').first().getAttribute('href');

    expect(href).toMatch(/^\/offer\/[\w-]+$/);
  });

  test('H10: history survives reload and city switch, capped at four', async ({page}) => {
    await openMain(page);
    const titles: string[] = [];

    for (const index of [0, 1, 2, 3, 4]) {
      titles.push(await visitCard(page, index));
    }

    const stored = await page.evaluate<string[], string>(
      (key) => JSON.parse(localStorage.getItem(key) ?? 'null') as string[],
      RECENT_KEY,
    );

    expect(stored).toHaveLength(4);
    expect(await titlesInSection(page)).toEqual([titles[4], titles[3], titles[2], titles[1]]);

    // Перезагрузка: блок на месте, порядок тот же.
    await page.reload();
    await openMain(page);
    expect(await titlesInSection(page)).toEqual([titles[4], titles[3], titles[2], titles[1]]);

    // Смена города: карточки берутся из полного каталога, не из выдачи.
    await page.getByRole('button', {name: 'Amsterdam', exact: true}).click();
    await expect(page.getByRole('heading', {name: '20 places to stay in Amsterdam'})).toBeVisible();
    expect(await titlesInSection(page)).toEqual([titles[4], titles[3], titles[2], titles[1]]);
  });
});

test.describe('KT-4 loader revalidation @kt4', () => {
  // Счётчик GET целевого предложения (ровно сам ресурс, без nearby).
  function trackOfferRequests(page: Page, offerId: string): () => number {
    let count = 0;
    const pattern = new RegExp(`/six-cities/offers/${offerId}(\\?|$)`);

    page.on('request', (request) => {
      if (request.method() === 'GET' && pattern.test(request.url()) && !request.url().includes('nearby')) {
        count += 1;
      }
    });

    return () => count;
  }

  test('M8: offline during offer load recovers with exactly one revalidate', async ({page}) => {
    await openMain(page);
    const href = await gridCards(page).first().locator('.place-card__title a').getAttribute('href');
    const offerId = (href ?? '').split('/').pop() ?? '';
    const title = (await cardTitles(page))[0];
    const requests = trackOfferRequests(page, offerId);

    await setPageOffline(page, true);
    await gridCards(page).first().locator('.place-card__title a').click();

    // Экран ошибки маршрута + плашка H11; автоштурма повторами нет.
    await expect(page.getByRole('alert')).toBeVisible({timeout: 15_000});
    const failedAttempts = requests();

    expect(failedAttempts).toBe(1);

    await setPageOffline(page, false);

    // Ровно один повтор loader даёт страницу; новых циклов нет.
    await expect(page.getByRole('heading', {level: 1, name: title})).toBeVisible({timeout: 15_000});
    await expect.poll(requests).toBe(2);
    await page.waitForTimeout(1_500);
    expect(requests()).toBe(2);
  });

  test('M8: 404 offer stays silent across an offline->online cycle', async ({page}) => {
    const ghostId = 'kt4-definitely-missing-id';
    const requests = trackOfferRequests(page, ghostId);

    await page.goto(`/offer/${ghostId}`);
    await expect(page.getByRole('heading', {name: /404\s*Not Found/i})).toBeVisible({timeout: 15_000});

    const attempts = requests();

    expect(attempts).toBe(1);

    await setPageOffline(page, true);
    await setPageOffline(page, false);
    await page.waitForTimeout(1_500);
    expect(requests()).toBe(1);
    await expect(page.getByRole('heading', {name: /404\s*Not Found/i})).toBeVisible();
  });

  test('M8: healthy offer route makes no extra requests on reconnect', async ({page}) => {
    await openMain(page);
    const href = await gridCards(page).first().locator('.place-card__title a').getAttribute('href');
    const offerId = (href ?? '').split('/').pop() ?? '';
    const title = (await cardTitles(page))[0];
    const requests = trackOfferRequests(page, offerId);

    await gridCards(page).first().locator('.place-card__title a').click();
    await expect(page.getByRole('heading', {level: 1, name: title})).toBeVisible({timeout: 15_000});

    await setPageOffline(page, true);
    await setPageOffline(page, false);
    await page.waitForTimeout(1_500);

    // Один заход loader на showed-предложении и ни одного после reconnect.
    expect(requests()).toBe(1);
  });
});
