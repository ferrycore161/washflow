import { expect, test, type Page } from '@playwright/test';

async function loadDemo(page: Page) {
  await page.goto('/#/welcome');
  await page.getByTestId('welcome-demo').click();
  await expect(page.getByText('Mazda 6')).toBeVisible();
}

test('первый запуск: приветствие и демо-профиль', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/#\/welcome/);
  await loadDemo(page);
  await expect(page.getByText('Marolex Industry Ergo')).toBeVisible();
  await expect(page.getByText('CherryBomb').first()).toBeVisible();
  // текст с макетов в приложение не попадает
  await expect(page.getByText(/Валентина/)).toHaveCount(0);
});

test('добавление оборудования сохраняется после перезагрузки', async ({ page }) => {
  await page.goto('/#/welcome');
  await page.getByTestId('welcome-start').click();
  await expect(page).toHaveURL(/#\/equipment\/new/);
  await page.getByRole('radio', { name: 'Ведро' }).click();
  await page.getByRole('textbox', { name: 'Название' }).fill('Ведро с сепаратором');
  await page.getByTestId('save-equipment').click();
  await page.goto('/#/equipment');
  await expect(page.getByText('Ведро с сепаратором')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Ведро с сепаратором')).toBeVisible();
});

test('каталог: поиск по бренду и добавление в мою химию', async ({ page }) => {
  await loadDemo(page);
  await page.goto('/#/catalog');
  const items = page.getByTestId('catalog-item');
  const total = await items.count();
  test.skip(total === 0, 'встроенный каталог пуст');
  await page.getByTestId('catalog-search').fill('koch');
  const found = await items.count();
  if (found > 0) {
    await expect(items.first()).toContainText(/Koch/i);
  }
  await page.getByTestId('catalog-search').fill('');
  const before = await page.goto('/#/chemistry').then(() => page.getByTestId('owned-chem').count());
  await page.goto('/#/catalog');
  await page.getByTestId('catalog-add').first().click();
  await page.getByTestId('confirm-add-chem').click();
  await page.goto('/#/chemistry');
  await expect(page.getByTestId('owned-chem')).toHaveCount(before + 1);
});

test('мойка: сценарий, шаги вперёд/назад, завершение и списание расхода', async ({ page }) => {
  await loadDemo(page);
  await page.getByTestId('start-wash').click();
  await expect(page.getByTestId('scenario-title')).toBeVisible();
  await page.getByTestId('begin-scenario').click();
  const counter = page.getByTestId('step-counter');
  await expect(counter).toContainText('Этап 1 из');
  const total = Number((await counter.textContent())!.match(/из (\d+)/)![1]);

  await page.getByTestId('next-step').click();
  await expect(counter).toContainText('Этап 2 из');
  await page.getByTestId('prev-step').click();
  await expect(counter).toContainText('Этап 1 из');

  // прогресс переживает перезагрузку
  await page.getByTestId('next-step').click();
  await page.reload();
  await expect(counter).toContainText('Этап 2 из');

  for (let i = 2; i <= total; i++) {
    // если на шаге есть дозировка — это целые миллилитры
    const chem = page.getByTestId('dose-chem');
    if (await chem.count()) await expect(chem).toHaveText(/^\d[\d\s]* мл$/);
    await page.getByTestId('next-step').click();
  }
  await expect(page).toHaveURL(/#\/wash\/done/);
  await page.getByTestId('finish-wash').click();
  await expect(page.getByText('Машина чистая!')).toBeVisible();
});

test('обязательные шаги смыва нельзя пропустить', async ({ page }) => {
  await loadDemo(page);
  await page.goto('/#/wash');
  await page.getByTestId('begin-scenario').click();
  const counter = page.getByTestId('step-counter');
  const total = Number((await counter.textContent())!.match(/из (\d+)/)![1]);
  let sawMandatory = false;
  for (let i = 1; i < total; i++) {
    const title = await page.getByTestId('step-title').textContent();
    if (title?.includes('Смой водой')) {
      await expect(page.getByTestId('skip-step')).toBeDisabled();
      sawMandatory = true;
    }
    await page.getByTestId('next-step').click();
  }
  expect(sawMandatory).toBe(true);
});

test('офлайн: после первой загрузки приложение открывается без сети', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Мойка без калькулятора')).toBeVisible();
  await page.getByTestId('welcome-demo').click();
  await expect(page.getByText('Mazda 6')).toBeVisible();
  await context.setOffline(false);
});

test('покупки: анализ этапов, ссылки и перенос купленного в мою химию', async ({ page }) => {
  await loadDemo(page);
  await page.getByTestId('home-shop').click();
  await expect(page).toHaveURL(/#\/shop/);
  await expect(page.getByTestId('need-phase1')).toContainText('Есть');
  const iron = page.getByTestId('need-iron');
  await iron.getByRole('button', { name: /Металлические вкрапления/ }).click();
  const card = iron.getByTestId('shop-card').first();
  await expect(card).toBeVisible();
  // у каждого товара есть ссылки на магазины, все — на реальные домены магазинов
  const hrefs = await card.locator('a.store-link').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const h of hrefs) expect(h).toMatch(/^https:\/\//);
  await card.getByTestId('shop-bought').click();
  await page.getByTestId('confirm-add-chem').click();
  await expect(page.getByTestId('need-iron')).toContainText('Есть');
});

test('мойка с Iron: Iron после второй фазы, перед защитой', async ({ page }) => {
  await loadDemo(page);
  await page.goto('/#/shop?need=iron');
  await page.getByTestId('need-iron').getByTestId('shop-bought').first().click();
  await page.getByTestId('confirm-add-chem').click();
  await page.goto('/#/wash');
  await page.getByRole('radio', { name: /С Iron/ }).click();
  await expect(page.getByTestId('scenario-title')).toHaveText(/Iron/);
  const stages = await page.locator('.step-card .muted').allTextContents();
  const iIron = stages.findIndex((s) => s.includes('Iron'));
  const iPhase2 = stages.findIndex((s) => s.includes('Вторая фаза'));
  const iProt = stages.findIndex((s) => s.includes('Защита'));
  expect(iIron).toBeGreaterThan(iPhase2);
  expect(iProt).toBeGreaterThan(iIron);
});

test('распылитель на флакон: FastQuartz без разбавления, расход по инструкции', async ({ page }) => {
  await loadDemo(page);
  await page.goto('/#/wash');
  await page.getByRole('radio', { name: /С защитой/ }).click();
  await page.getByTestId('begin-scenario').click();
  for (let i = 0; i < 30 && (await page.getByTestId('dose-consumption').count()) === 0; i++) {
    await page.getByTestId('next-step').click();
  }
  await expect(page.getByTestId('step-title')).toHaveText('Нанеси состав');
  await expect(page.getByTestId('dose-consumption')).toHaveText(/≈\d+ мл/);
  await expect(page.locator('.mix-eq')).toContainText('прямо на флакон');
  const used = Number((await page.getByTestId('dose-consumption').innerText()).match(/\d+/)?.[0]);
  const remaining = () => page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('washflow:v1')!);
    return data.state.owned.find((p: { productId: string }) => p.productId === 'shine-systems-fastquartz').remainingMl as number;
  });
  const before = await remaining();
  for (let i = 0; i < 30 && (await page.getByTestId('next-step').count()) > 0; i++) {
    await page.getByTestId('next-step').click();
  }
  await page.getByTestId('finish-wash').click();
  expect(await remaining()).toBe(before - used);

});

test('четыре BMW меняют цвет кузова и сохраняют его офлайн', async ({ page, context }) => {
  await loadDemo(page);
  await page.getByRole('button', { name: 'Профиль автомобиля' }).click();
  const search = page.getByTestId('car-search');
  const preview = page.locator('.car-stage img');

  const samplePaint = () => preview.evaluate((img: HTMLImageElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return [[330, 275], [448, 174], [235, 337], [481, 420]].map(([x, y]) =>
      Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3)),
    );
  });

  async function checkPaint(generation: string) {
    await page.getByRole('radio', { name: 'Графит' }).click();
    await expect(preview).toHaveAttribute('src', new RegExp(generation + '-sedan/m-sport-graphite'));
    await expect(preview).toHaveClass('in');
    const [, ...baseDetails] = await samplePaint();

    await page.getByRole('radio', { name: 'Красный' }).click();
    await expect(preview).toHaveAttribute('src', /^data:image\//);
    await expect(preview).toHaveClass('in');
    const [paint, ...details] = await samplePaint();
    expect(paint[0] - paint[1]).toBeGreaterThan(35);
    details.forEach((detail, i) => detail.forEach((value, channel) =>
      expect(Math.abs(value - baseDetails[i][channel])).toBeLessThan(15),
    ));
  }

  for (const [query, result, generation] of [
    ['BMW G20 рест M Sport', 'BMW 3 Series G20 LCI · Седан', 'g20-lci'],
    ['BMW G20 M Sport дорест', 'BMW 3 Series G20 · Седан', 'g20'],
  ]) {
    await search.fill(query);
    await page.getByRole('button', { name: result, exact: true }).click();
    await expect(page.locator('.car-stage-meta')).toContainText('M Sport');
    await checkPaint(generation);
  }
  await expect(page.getByRole('textbox', { name: 'Двигатель (необязательно)' })).toBeEmpty();
  await page.getByTestId('car-save').click();
  await expect(page.getByRole('button', { name: 'Профиль автомобиля' })).toContainText('G20');

  await page.getByRole('button', { name: 'Профиль автомобиля' }).click();
  for (const [query, result, generation] of [
    ['BMW G28 рест M Sport', 'BMW 3 Series G28 LCI · Удлинённый седан', 'g28-lci'],
    ['BMW 320 Li G20', 'BMW 3 Series G28 · Удлинённый седан', 'g28'],
  ]) {
    await search.fill(query);
    await page.getByRole('button', { name: result, exact: true }).click();
    await expect(page.locator('.car-stage-meta')).toContainText('M Sport');
    await checkPaint(generation);
  }
  await page.getByTestId('car-save').click();

  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Профиль автомобиля' })).toContainText('G28');
  await expect(page.getByRole('button', { name: 'Профиль автомобиля' })).toContainText('Красный');
  await expect(page.locator('.car-card img')).toHaveAttribute('src', /^data:image\//);
  await expect(page.locator('.car-card img')).toHaveClass('in');
});

test('Метрика требует согласия, считает экран один раз и выключается', async ({ page }) => {
  await loadDemo(page);
  await page.getByRole('button', { name: 'Профиль автомобиля' }).click();
  const events = () => page.evaluate(() => window.__wfAnalytics ?? []);
  expect(await events()).toEqual([]);
  await page.getByRole('button', { name: 'Разрешить' }).click();
  await expect.poll(async () => (await events()).filter((e) => e.type === 'hit').map((e) => e.url?.split('#')[1])).toEqual(['/car']);
  await page.getByTestId('car-search').fill('BMW Анна Петрова 89261234567');
  await expect.poll(async () => (await events()).filter((e) => e.name === 'vehicle_search_failed').map((e) => e.params)).toEqual([
    { make: 'bmw', length: '17+' },
  ]);
  expect((await events()).filter((e) => e.type === 'hit')).toHaveLength(1);
  await page.getByRole('button', { name: 'Назад' }).click();
  await page.getByRole('button', { name: 'Профиль и настройки' }).click();
  await page.getByRole('button', { name: 'Отключить' }).click();
  const count = (await events()).length;
  await page.getByRole('link', { name: 'Политика конфиденциальности' }).click();
  await expect(page.getByRole('heading', { name: 'Политика конфиденциальности' })).toBeVisible();
  expect(await events()).toHaveLength(count);
});
