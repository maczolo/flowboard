/* Visual regression smoke tests. Run `npm run test:visual` to compare.
   Baseline images are created with: npm run test:visual -- --update-snapshots */
const { test, expect } = require('@playwright/test');
const path = require('node:path');

const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
const FIXED_NOW = new Date('2026-12-02T09:00:00');

test.beforeEach(async ({ page }) => {
  // Pin Date.now so seeded activity and relative time labels stay stable.
  await page.clock.setFixedTime(FIXED_NOW);
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('flowboard.toured', '1');
    localStorage.setItem('flowboard.workspaceSetup', '1');
    indexedDB.deleteDatabase('flowboard');
  });
  await page.reload();
  await page.clock.setFixedTime(FIXED_NOW);
});

test('home view matches baseline', async ({ page }) => {
  await expect(page.locator('.board-grid')).toBeVisible();
  // The greeting is time-dependent; pin it so the baseline is stable across runs.
  await page.evaluate(() => {
    const heading = document.querySelector('.home-hero h1');
    if (heading) heading.textContent = 'Good morning, You';
  });
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('home.png', { fullPage: false, animations: 'disabled' });
});

test('board view matches baseline', async ({ page }) => {
  await page.locator('.board-tile[data-id="b_launch"]').click();
  await expect(page.locator('#canvas')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('board.png', { fullPage: false, animations: 'disabled' });
});

test('my work view matches baseline', async ({ page }) => {
  await page.locator('.topbar [data-action="open-work"]').click();
  await expect(page.locator('.work-view')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('work.png', { fullPage: false, animations: 'disabled' });
});

test('today view matches baseline', async ({ page }) => {
  await page.locator('.topbar [data-action="open-today"]').click();
  await expect(page.locator('.today-view')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('today.png', { fullPage: false, animations: 'disabled' });
});

test('portfolio view matches baseline', async ({ page }) => {
  await page.locator('.home-toolbar [data-action="open-portfolio"]').click();
  await expect(page.locator('.portfolio-view')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('portfolio.png', { fullPage: false, animations: 'disabled' });
});
