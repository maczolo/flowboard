const { test, expect } = require('@playwright/test');
const path = require('node:path');
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');

test.beforeEach(async ({ page }) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('flowboard.toured', '1');
    localStorage.setItem('flowboard.workspaceSetup', '1');
    indexedDB.deleteDatabase('flowboard');
  });
  await page.reload();
});

test('power features smoke', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.locator('.board-tile[data-id="b_launch"]').click();
  await expect(page.locator('.board-view')).toBeVisible();

  // Card type + priority
  await page.locator('.card').first().click();
  await expect(page.locator('.modal')).toBeVisible();
  await page.locator('[data-action="card-type"]').click();
  await page.getByRole('button', { name: 'Bug' }).click();
  await page.locator('[data-action="card-priority"]').click();
  await page.getByRole('button', { name: 'Urgent' }).click();
  await page.locator('[data-action="close-modal"]').click();
  await expect(page.locator('.type-badge.type-bug').first()).toBeVisible();
  await expect(page.locator('.priority-badge.priority-urgent').first()).toBeVisible();

  // WIP limit
  await page.locator('[data-action="list-menu"]').first().click();
  await page.getByRole('button', { name: /WIP limit/ }).click();
  await page.locator('[data-wip-input]').fill('1');
  await page.locator('[data-wip-save]').click();
  await expect(page.locator('.wip-badge').first()).toBeVisible();

  // Dependency graph
  await page.locator('.board-head [data-action="board-menu"]').click();
  await page.getByRole('button', { name: 'Dependency graph' }).click();
  await expect(page.getByRole('heading', { name: 'Dependencies' })).toBeVisible();
  await page.locator('.dialog [data-close]').click();

  // Flow charts
  await page.locator('.board-head [data-action="board-menu"]').click();
  await page.getByRole('button', { name: 'Sprint burndown & flow' }).click();
  await expect(page.locator('.flow-chart')).not.toHaveCount(0);
  await page.locator('.dialog [data-close]').click();

  // Calendar sync dialog
  await page.locator('.board-head [data-action="board-menu"]').click();
  await page.getByRole('button', { name: 'Calendar sync…' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar sync' })).toBeVisible();
  await page.locator('.dialog [data-close]').click();

  // Filter by priority/type
  await page.locator('[data-action="toggle-filters"]').click();
  await page.locator('[data-filter-priority]').selectOption('urgent');
  await expect(page.locator('.filter-chip').filter({ hasText: 'Priority: urgent' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Keyboard home + heatmap
  await page.keyboard.press('h');
  await expect(page.locator('.home-heatmap')).toBeVisible();
  expect(await page.locator('.heat-cell').count()).toBeGreaterThan(300);

  expect(errors).toEqual([]);
});
