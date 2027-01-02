const { test, expect } = require('@playwright/test');

async function longPressStack(page, sourceName, destinationName) {
  const source = page.locator('.card').filter({
    has: page.locator('.name').getByText(sourceName, { exact: true })
  });
  const destination = page.locator('.card').filter({
    has: page.locator('.name').getByText(destinationName, { exact: true })
  });
  const destinationBox = await destination.boundingBox();
  expect(await source.count()).toBe(1);
  expect(destinationBox).not.toBeNull();

  await source.hover();
  await page.mouse.down();
  await expect(page.locator('#dragPreview')).toBeVisible({ timeout: 2000 });
  await page.mouse.move(
    destinationBox.x + destinationBox.width / 2,
    destinationBox.y + destinationBox.height / 2 + 57.4,
    { steps: 12 }
  );
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') pageErrors.push(message.text());
  });
  await page.goto('/');
  await expect(page.locator('#workspace')).toBeVisible();
  expect(pageErrors, 'browser console/page errors during startup').toEqual([]);
});

test('starts with the expected three cards and core interface', async ({ page }) => {
  await expect(page).toHaveTitle('CardWorld');
  await expect(page.locator('.card')).toHaveCount(3);
  await expect(page.locator('.card .name')).toHaveText(['사람', '나무', '곡식']);
  await expect(page.locator('#gold')).toHaveText('180');
  await expect(page.locator('#sell')).toBeVisible();
  const workspace = await page.locator('#workspace').boundingBox();
  for (const card of await page.locator('.card').all()) {
    const bounds = await card.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(workspace.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(workspace.x + workspace.width);
    expect(bounds.y).toBeGreaterThanOrEqual(workspace.y);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(workspace.y + workspace.height);
  }
});

test('shop opens, displays resources, and purchases a card', async ({ page }) => {
  await page.getByRole('button', { name: /상점 열기/ }).click();
  await expect(page.locator('#shop')).toHaveClass(/open/);
  const fruit = page.locator('.shop-card').filter({
    has: page.locator('strong').getByText('과일', { exact: true })
  });
  await expect(fruit).toHaveCount(1);
  await expect(fruit).toBeVisible();
  await fruit.getByRole('button', { name: /구매/ }).click();
  await expect(page.locator('.card')).toHaveCount(4);
  await expect(page.locator('.card .name').filter({ hasText: /^과일$/ })).toHaveCount(1);
  await expect(page.locator('#gold')).toHaveText('156');
});

test('shop item description toggles without purchasing', async ({ page }) => {
  await page.getByRole('button', { name: /상점 열기/ }).click();
  const wood = page.locator('.shop-card').filter({
    has: page.locator('strong').getByText('나무', { exact: true })
  });
  await expect(wood).toHaveCount(1);
  await wood.click();
  await expect(wood).toHaveClass(/show-description/);
  await expect(wood.locator('.description')).toContainText('5회 생산하면 소멸');
  await expect(page.locator('.card')).toHaveCount(3);
});

test('long-press drag can sell a single card', async ({ page }) => {
  const target = page.locator('.card').filter({
    has: page.locator('.name').getByText('사람', { exact: true })
  });
  const source = await target.boundingBox();
  const destination = await page.locator('#sell').boundingBox();
  expect(source).not.toBeNull();
  expect(destination).not.toBeNull();

  await target.hover();
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await target.evaluate(el => { el.addEventListener('pointerdown', () => { el.dataset.testPointerDown = 'received'; }, { once: true }); });
  await page.mouse.down();
  await expect(target).toHaveAttribute('data-test-pointer-down', 'received');
  // The game's actual long-press threshold is 380 ms.
  await expect(page.locator('#dragPreview')).toBeVisible({ timeout: 2000 });

  await page.mouse.move(
    destination.x + destination.width / 2,
    destination.y + destination.height / 2,
    { steps: 12 }
  );
  await expect(page.locator('#dragPreview')).toHaveClass(/over-sell/);
  await page.mouse.up();

  await expect(page.locator('.card')).toHaveCount(2);
  await expect(page.locator('.card .name').filter({ hasText: /^사람$/ })).toHaveCount(0);
  await expect(page.locator('#gold')).toHaveText('215');
});


test('person plus wood produces one lumber card after the real production interval', async ({ page }) => {
  await longPressStack(page, '사람', '나무');
  await expect(page.locator('.recipe-progress')).toHaveCount(1);
  await expect(page.locator('.card .name').filter({ hasText: /^목재$/ })).toHaveCount(1, { timeout: 7000 });
  await expect(page.locator('.card .name').filter({ hasText: /^사람$/ })).toHaveCount(1);
  await expect(page.locator('.card .name').filter({ hasText: /^나무$/ })).toHaveCount(1);
});

test('an extra connected card invalidates the active recipe before production', async ({ page }) => {
  await longPressStack(page, '사람', '나무');
  await expect(page.locator('.recipe-progress')).toHaveCount(1);
  await longPressStack(page, '곡식', '사람');
  await expect(page.locator('.recipe-progress')).toHaveCount(0);
  await page.waitForTimeout(5500);
  await expect(page.locator('.card .name').filter({ hasText: /^목재$/ })).toHaveCount(0);
  await expect(page.locator('.card .name').filter({ hasText: /^나무$/ })).toHaveCount(1);
});

test('wood is deleted after five production cycles while the person remains', async ({ page }) => {
  await longPressStack(page, '사람', '나무');
  const wood = page.locator('.card .name').filter({ hasText: /^나무$/ });
  await expect(wood).toHaveCount(1);
  await expect(wood).toHaveCount(0, { timeout: 30000 });
  await expect(page.locator('.card .name').filter({ hasText: /^사람$/ })).toHaveCount(1);
  await expect(page.locator('.card .name').filter({ hasText: /^목재$/ })).toHaveCount(5);
  await expect(page.locator('.recipe-progress')).toHaveCount(0);
});


async function buyFromShop(page, name) {
  await page.getByRole('button', { name: /상점 열기/ }).click();
  let item = page.locator('.shop-card').filter({
    has: page.locator('strong').getByText(name, { exact: true })
  });
  if (await item.count() === 0) {
    await page.locator('[data-tab="actions"]').click();
    item = page.locator('.shop-card').filter({
      has: page.locator('strong').getByText(name, { exact: true })
    });
  }
  await expect(item).toHaveCount(1);
  await item.getByRole('button', { name: /구매/ }).click();
  await expect(page.locator('.card').filter({
    has: page.locator('.name').getByText(name, { exact: true })
  })).toHaveCount(1);
  await page.getByRole('button', { name: /상점 닫기/ }).click();
  await expect(page.locator('#shop')).not.toHaveClass(/open/);
}

test('stone mining produces five stone blocks and deletes the depleted stone card', async ({ page }) => {
  await buyFromShop(page, '돌');
  await longPressStack(page, '돌', '사람');
  await expect(page.locator('.recipe-progress')).toHaveCount(1);
  await expect(page.locator('.card .name').filter({ hasText: /^석재$/ })).toHaveCount(5, { timeout: 40000 });
  await expect(page.locator('.card .name').filter({ hasText: /^돌$/ })).toHaveCount(0);
  await expect(page.locator('.card .name').filter({ hasText: /^사람$/ })).toHaveCount(1);
  await expect(page.locator('.recipe-progress')).toHaveCount(0);
});

test('one-time wood material is consumed when a stick is crafted', async ({ page }) => {
  await buyFromShop(page, '목재');
  await longPressStack(page, '목재', '사람');
  await expect(page.locator('.card .name').filter({ hasText: /^막대기$/ })).toHaveCount(1, { timeout: 8000 });
  await expect(page.locator('.card .name').filter({ hasText: /^목재$/ })).toHaveCount(0);
  await expect(page.locator('.card .name').filter({ hasText: /^사람$/ })).toHaveCount(1);
  await expect(page.locator('.recipe-progress')).toHaveCount(0);
});

test('grain gathering produces food and consumes the grain and gathering cards', async ({ page }) => {
  await buyFromShop(page, '채집');
  await longPressStack(page, '채집', '사람');
  await longPressStack(page, '곡식', '사람');
  await expect(page.locator('.recipe-progress')).toHaveCount(1);
  await expect(page.locator('.card .name').filter({ hasText: /^식량$/ })).toHaveCount(5, { timeout: 40000 });
  await expect(page.locator('.card .name').filter({ hasText: /^곡식$/ })).toHaveCount(0);
  await expect(page.locator('.card .name').filter({ hasText: /^채집$/ })).toHaveCount(0);
  await expect(page.locator('.card .name').filter({ hasText: /^사람$/ })).toHaveCount(1);
});
) })).toHaveCount(1);
  await page.getByRole('button', { name: /상점 닫기/ }).click();
  await expect(page.locator('#shop')).not.toHaveClass(/open/);
}

test('stone mining produces five stone blocks and deletes the depleted stone card', async ({ page }) => {
  await buyFromShop(page, '돌');
  await longPressStack(page, '돌', '사람');
  await expect(page.locator('.recipe-progress')).toHaveCount(1);
  await expect(page.locator('.card .name').filter({ hasText: /^석재$/ })).toHaveCount(5, { timeout: 40000 });
  await expect(page.locator('.card .name').filter({ hasText: /^돌$/ })).toHaveCount(0);
  await expect(page.locator('.card .name').filter({ hasText: /^사람$/ })).toHaveCount(1);
  await expect(page.locator('.recipe-progress')).toHaveCount(0);
});

test('one-time wood material is consumed when a stick is crafted', async ({ page }) => {
  await buyFromShop(page, '목재');
  await longPressStack(page, '목재', '사람');
  await expect(page.locator('.card .name').filter({ hasText: /^막대기$/ })).toHaveCount(1, { timeout: 8000 });
  await expect(page.locator('.card .name').filter({ hasText: /^목재$/ })).toHaveCount(0);
  await expect(page.locator('.card .name').filter({ hasText: /^사람$/ })).toHaveCount(1);
  await expect(page.locator('.recipe-progress')).toHaveCount(0);
});

test('grain gathering produces food and consumes the grain and gathering cards', async ({ page }) => {
  await buyFromShop(page, '채집');
  await longPressStack(page, '채집', '사람');
  await longPressStack(page, '곡식', '사람');
  await expect(page.locator('.recipe-progress')).toHaveCount(1);
  await expect(page.locator('.card .name').filter({ hasText: /^식량$/ })).toHaveCount(5, { timeout: 40000 });
  await expect(page.locator('.card .name').filter({ hasText: /^곡식$/ })).toHaveCount(0);
  await expect(page.locator('.card .name').filter({ hasText: /^채집$/ })).toHaveCount(0);
  await expect(page.locator('.card .name').filter({ hasText: /^사람$/ })).toHaveCount(1);
});
