/* Browser smoke tests. Install once with `npm install` and run `npm run test:e2e`.
   The app itself needs no npm packages; these tests are optional tooling. */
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

test('home shows the three seeded boards', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Your boards' })).toBeVisible();
  await expect(page.locator('.board-tile:not(.new)')).toHaveCount(3);
});

test('home dashboard summarises work and filters by search', async ({ page }) => {
  await expect(page.locator('.home-hero')).toBeVisible();
  await expect(page.locator('.home-stat')).toHaveCount(4);
  await expect(page.locator('.home-widget')).toHaveCount(3);
  await expect(page.locator('.home-row').first()).toBeVisible();

  const search = page.locator('[data-role="search"]');
  await search.fill('pricing');
  await expect(page.locator('.search-card')).toHaveCount(2);
  await expect(page.locator('.board-tile[data-id="b_launch"]')).not.toHaveClass(/is-filtered-out/);
  await expect(page.locator('.board-tile[data-id="b_personal"]')).toHaveClass(/is-filtered-out/);

  await search.fill('');
  await expect(page.locator('.board-tile[data-id="b_personal"]')).not.toHaveClass(/is-filtered-out/);
});

test('my work collects assigned cards across boards', async ({ page }) => {
  await page.locator('.topbar [data-action="open-work"]').click();
  await expect(page.getByRole('heading', { name: 'My work' })).toBeVisible();
  await expect(page.locator('.work-group')).not.toHaveCount(0);

  const row = page.locator('.work-row').first();
  const title = (await row.locator('.work-title').textContent()).trim();
  await row.locator('.work-open').click();
  await expect(page.locator('.modal')).toBeVisible();
  await expect(page.locator('.modal-title')).toHaveValue(title);

  await page.keyboard.press('Escape');
  await page.locator('.topbar [data-action="open-work"]').click();
  const today = page.locator('.work-group.tone-warn .work-row');
  const before = await today.count();
  await today.first().locator('.work-check').click();
  await expect(page.locator('.work-group.tone-warn .work-row')).toHaveCount(before - 1);
  await page.locator('[data-action="work-toggle-completed"]').click();
  await expect(page.locator('.work-group.tone-ok .work-row')).not.toHaveCount(0);
});

test('a card can be added, archived, and undone', async ({ page }) => {
  await page.locator('.board-tile[data-id="b_launch"]').click();
  await page.locator('.list').first().getByRole('button', { name: 'Add a card' }).click();
  await page.locator('.composer textarea').fill('E2E card');
  await page.locator('.composer [data-action="commit-card"]').click();
  await expect(page.locator('.card', { hasText: 'E2E card' })).toBeVisible();

  await page.locator('.card', { hasText: 'E2E card' }).locator('[data-action="card-menu"]').click();
  await page.getByRole('button', { name: 'Archive card' }).click();
  await expect(page.locator('.card', { hasText: 'E2E card' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(page.locator('.card', { hasText: 'E2E card' })).toBeVisible();
});

test('card modal supports checklist and comments', async ({ page }) => {
  await page.locator('.board-tile[data-id="b_launch"]').click();
  await page.locator('.card').first().click();
  await expect(page.locator('.modal')).toBeVisible();

  await page.locator('[data-role="checklist-input"]').fill('Verify checklist');
  await page.locator('[data-role="checklist-form"] button[type="submit"]').click();
  await expect(page.locator('.check-item', { hasText: 'Verify checklist' })).toBeVisible();

  await page.locator('[data-role="comment-input"]').fill('Hello @Ava');
  await page.locator('[data-role="comment-form"] button[type="submit"]').click();
  await expect(page.locator('.comment', { hasText: 'Hello' })).toBeVisible();
  await expect(page.locator('.comment .mention')).toBeVisible();
});

test('command palette finds and runs commands', async ({ page }) => {
  await page.keyboard.press('Control+k');
  const input = page.locator('[data-cmd-input]');
  await expect(input).toBeVisible();
  await input.fill('calendar');
  await expect(page.locator('.cmd-item')).toHaveCount(2);
  await page.keyboard.press('Enter');
  await expect(page.locator('.command-dialog')).toHaveCount(0);
});

test('theme and views work', async ({ page }) => {
  await page.locator('.board-tile[data-id="b_launch"]').click();
  await page.locator('[data-action="set-view"][data-mode="calendar"]').click();
  await expect(page.locator('.cal-grid')).toBeVisible();
  await page.locator('[data-action="set-view"][data-mode="table"]').click();
  await expect(page.locator('.card-table')).toBeVisible();
  await page.locator('[data-action="toggle-theme"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
