const { test, expect } = require('@playwright/test');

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
