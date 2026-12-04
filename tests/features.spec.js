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

test('huddle dialog opens when a signaling transport is available', async ({ page }) => {
  await page.locator('.board-tile[data-id="b_launch"]').click();
  await page.evaluate(() => {
    ui.server.connected = true;
    ui.server.url = 'http://127.0.0.1:9';
    ui.server.token = 'test';
  });
  await page.locator('.board-head [data-action="board-menu"]').click();
  await page.getByRole('button', { name: 'Huddle' }).click();
  await expect(page.getByRole('heading', { name: 'Board huddle' })).toBeVisible();
  await expect(page.locator('[data-join-huddle]')).toBeVisible();
});

test('saved view tabs and today panel', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.locator('.board-tile[data-id="b_launch"]').click();
  await expect(page.locator('.saved-view-tabs')).toBeVisible();

  await page.locator('[data-action="toggle-filters"]').click();
  await page.locator('[data-filter-priority]').selectOption('urgent');
  await page.keyboard.press('Escape');
  await expect(page.locator('.filter-chip').filter({ hasText: 'Priority: urgent' })).toBeVisible();

  await page.locator('.saved-view-tab.add').click();
  await expect(page.getByRole('heading', { name: 'Saved views' })).toBeVisible();
  await page.locator('[data-view-name]').fill('Urgent only');
  await page.locator('[data-save-view]').click();
  await page.locator('.dialog [data-close]').click();

  const savedTab = page.locator('.saved-view-tab').filter({ hasText: 'Urgent only' });
  await expect(savedTab).toBeVisible();
  await savedTab.click();
  await expect(page.locator('.saved-view-tab.active')).toContainText('Urgent only');
  await expect(page.locator('.filter-chip').filter({ hasText: 'Priority: urgent' })).toBeVisible();

  await page.locator('.saved-view-tab').filter({ hasText: 'All cards' }).click();
  await expect(page.locator('.filter-chip').filter({ hasText: 'Priority: urgent' })).toHaveCount(0);

  await page.keyboard.press('h');
  await expect(page.locator('.home-today')).toBeVisible();
  const panelActions = page.locator('.home-today .today-row-actions .today-action');
  await expect(panelActions.first()).toBeVisible();
  await page.locator('.home-today [data-action="today-reschedule"]').first().click();
  await expect(page.locator('.toast').filter({ hasText: 'Moved to tomorrow' })).toBeVisible();
  await page.locator('.home-today [data-action="pin-card"]').first().click();
  await expect(page.locator('#focus-dock .dock-chip')).toHaveCount(1);
  await page.locator('.today-focus').click();
  await expect(page.getByRole('heading', { name: 'Focus timer' })).toBeVisible();
  await page.locator('.dialog [data-close]').click();
  await page.keyboard.press('f');
  await expect(page.getByRole('heading', { name: 'Focus timer' })).toBeVisible();
  await page.locator('.dialog [data-close]').click();

  expect(errors).toEqual([]);
});

test('today view plans and reschedules work', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.keyboard.press('t');
  await expect(page.locator('.today-view')).toBeVisible();
  await expect(page.locator('.today-view h1')).toHaveText('Today');
  await expect(page.locator('.today-tile')).toHaveCount(4);
  await expect(page.locator('.today-view .work-row').first()).toBeVisible();

  const firstPin = page.locator('.today-view [data-action="pin-card"]').first();
  await firstPin.click();
  await expect(page.locator('#focus-dock')).toBeVisible();
  await expect(page.locator('#focus-dock .dock-chip')).toHaveCount(1);

  const tomorrowRow = page.locator('.today-group[data-group="tomorrow"] .today-row').first();
  const tomorrowTitle = (await tomorrowRow.locator('.work-title').textContent())?.trim();
  await tomorrowRow.locator('[data-action="today-schedule"]').click();
  await expect(page.locator('.today-group[data-group="today"]')).toContainText(tomorrowTitle);
  await expect(page.locator('.toast').filter({ hasText: 'Moved to today' })).toBeVisible();

  const rescheduleRow = page.locator('.today-view .today-row').filter({ has: page.locator('[data-action="today-reschedule"]') }).first();
  const rescheduleTitle = (await rescheduleRow.locator('.work-title').textContent())?.trim();
  await rescheduleRow.locator('[data-action="today-reschedule"]').click();
  await expect(page.locator('.today-group[data-group="tomorrow"]')).toContainText(rescheduleTitle);
  await expect(page.locator('.toast').filter({ hasText: 'Moved to tomorrow' })).toBeVisible();

  const doneRow = page.locator('.today-view .today-row').filter({ has: page.locator('.work-check:not([disabled])') }).first();
  const doneTitle = (await doneRow.locator('.work-title').textContent())?.trim();
  await doneRow.locator('.work-check').click();
  await expect(page.locator('.today-group[data-group="done"]')).toContainText(doneTitle);
  await page.locator('.today-group[data-group="done"] [data-action="today-clear-done"]').click();
  await expect(page.locator('.toast').filter({ hasText: /Archived \d+ completed card/ })).toBeVisible();
  await expect(page.locator('.today-group[data-group="done"]')).toHaveCount(0);
  await expect(page.locator('.today-wrap')).toBeVisible();
  await expect(page.locator('.today-wrap')).toContainText('Daily wrap-up');
  await expect(page.locator('.today-wrap')).toContainText('Archived');

  await page.keyboard.press('h');
  await page.locator('.topbar [data-action="open-today"]').click();
  await expect(page.locator('.today-view')).toBeVisible();
  await page.locator('[data-role="search"]').fill('zzz-no-match');
  await expect(page.locator('.today-view .work-row:not(.is-filtered-out)')).toHaveCount(0);
  await page.locator('[data-role="search"]').fill('');
  await expect(page.locator('.today-view .work-row:not(.is-filtered-out)').first()).toBeVisible();

  expect(errors).toEqual([]);
});

test('today keyboard flow and per-card focus sessions', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.keyboard.press('t');
  await expect(page.locator('.today-view')).toBeVisible();

  // J/K move a visible cursor through the rows.
  await page.keyboard.press('j');
  const cursor = page.locator('.today-view .today-row.is-cursor');
  await expect(cursor).toHaveCount(1);
  const firstId = await cursor.getAttribute('data-card-id');
  const firstTitle = (await cursor.locator('.work-title').textContent())?.trim();
  await page.keyboard.press('j');
  expect(await page.locator('.today-view .today-row.is-cursor').getAttribute('data-card-id')).not.toBe(firstId);
  await page.keyboard.press('k');
  await expect(page.locator('.today-view .today-row.is-cursor')).toHaveAttribute('data-card-id', firstId);

  // P pins the focused card.
  await page.keyboard.press('p');
  await expect(page.locator('#focus-dock .dock-chip')).toHaveCount(1);

  // S reschedules the focused card.
  await page.keyboard.press('s');
  await expect(page.locator('.toast').filter({ hasText: 'Moved to tomorrow' })).toBeVisible();
  await expect(page.locator('.today-group[data-group="tomorrow"]')).toContainText(firstTitle);

  // F starts a focus session for the focused card and logs the time when it completes.
  await page.clock.install();
  await page.keyboard.press('f');
  await expect(page.getByRole('heading', { name: 'Focus timer' })).toBeVisible();
  await expect(page.locator('.dialog')).toContainText(firstTitle);
  await expect(page.locator('.dialog [data-focus-total]')).toBeVisible();
  await page.locator('[data-timer-toggle]').click();
  await page.clock.runFor(25 * 60 * 1000);
  await expect(page.locator('.toast').filter({ hasText: /Focus session complete — logged 25m/ })).toBeVisible();
  const entries = await page.evaluate((id) => findCardById(state, id)?.card.time?.entries?.length || 0, firstId);
  expect(entries).toBeGreaterThan(0);
  await page.locator('.dialog [data-close]').click();

  // X completes the focused card.
  await page.keyboard.press('x');
  await expect(page.locator('.today-group[data-group="done"]')).toContainText(firstTitle);

  expect(errors).toEqual([]);
});

test('today view filters by label and priority', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.keyboard.press('t');
  await expect(page.locator('.today-view')).toBeVisible();
  const before = await page.locator('.today-view .today-row').count();

  await page.locator('.today-view [data-action="today-filters"]').click();
  await expect(page.locator('.popover')).toContainText('Filter Today');
  await page.locator('.popover input[data-today-filter-label="l_home"]').check();
  await expect(page.locator('.today-filter-bar')).toContainText('Home');
  await expect(page.locator('[data-today-filter-count]')).toHaveText('1');
  const filtered = await page.locator('.today-view .today-row').count();
  expect(filtered).toBeGreaterThan(0);
  expect(filtered).toBeLessThan(before);

  await page.locator('.popover select[data-today-filter-priority]').selectOption('urgent');
  await expect(page.locator('.today-view .today-row')).toHaveCount(0);
  await expect(page.locator('.work-empty-all')).toContainText('No cards match these filters');
  await expect(page.locator('[data-today-filter-count]')).toHaveText('2');

  await page.locator('.popover [data-today-filter-clear]').click();
  await expect(page.locator('.today-filter-bar')).toHaveCount(0);
  await expect(page.locator('.today-view .today-row')).toHaveCount(before);

  expect(errors).toEqual([]);
});

test('focus dock queues pinned cards', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.keyboard.press('t');
  await expect(page.locator('.today-view')).toBeVisible();
  const pins = page.locator('.today-view [data-action="pin-card"]');
  await pins.nth(0).click();
  await pins.nth(1).click();
  await expect(page.locator('#focus-dock .dock-chip')).toHaveCount(2);

  const chips = page.locator('#focus-dock .dock-chip');
  const firstTitle = (await chips.nth(0).textContent())?.trim();
  const secondTitle = (await chips.nth(1).textContent())?.trim();

  await page.locator('#focus-dock [data-action="focus-queue"]').click();
  await expect(page.getByRole('heading', { name: 'Focus timer' })).toBeVisible();
  await expect(page.locator('[data-focus-queue-label]')).toHaveText('1 of 2 pinned');
  await expect(page.locator('.dialog')).toContainText(firstTitle);

  await page.clock.install();
  await page.locator('[data-timer-toggle]').click();
  await page.clock.runFor(25 * 60 * 1000);
  await expect(page.locator('.toast').filter({ hasText: /next up/ })).toBeVisible();
  await expect(page.locator('[data-focus-queue-label]')).toHaveText('2 of 2 pinned');
  await expect(page.locator('.dialog')).toContainText(secondTitle);
  const firstEntries = await page.evaluate((title) => {
    for (const board of state.boards) {
      for (const list of board.lists) {
        const card = list.cards.find((c) => c.title === title);
        if (card) return card.time?.entries?.length || 0;
      }
    }
    return 0;
  }, firstTitle);
  expect(firstEntries).toBeGreaterThan(0);
  await page.locator('.dialog [data-close]').click();

  expect(errors).toEqual([]);
});

test('card quick actions and board pulse', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.locator('.board-tile[data-id="b_launch"]').click();
  await expect(page.locator('.board-view')).toBeVisible();

  const cards = page.locator('.card');
  const before = await cards.count();
  await cards.first().hover();
  await page.locator('.card-quick [aria-label="Quick duplicate"]').first().click();
  await expect(cards).toHaveCount(before + 1);
  await expect(page.locator('.toast').filter({ hasText: 'Card duplicated' })).toBeVisible();

  await page.locator('.board-head [data-action="toggle-pulse"]').click();
  await expect(page.locator('.pulse-rail')).toBeVisible();
  await expect(page.locator('.pulse-rail')).toContainText('Board pulse');
  await expect(page.locator('.pulse-stat').first()).toBeVisible();
  const openable = page.locator('.pulse-event.openable').first();
  await expect(openable).toBeVisible();
  await openable.click();
  await expect(page.locator('.card[data-card-id="c_landing"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.pulse-rail [data-action="pulse-filter-overdue"]').click();
  await expect(page.locator('.filter-chip').filter({ hasText: 'Overdue' })).toBeVisible();
  await expect(page.locator('.card:not(.is-filtered-out)').first()).toBeVisible();
  await page.locator('.filter-clear').click();
  await expect(page.locator('.filter-chip')).toHaveCount(0);
  await page.locator('.pulse-rail [data-action="toggle-pulse"]').click();
  await expect(page.locator('.pulse-rail')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('editable table view sorts, groups, and hides columns', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.locator('.board-tile[data-id="b_launch"]').click();
  await page.locator('[data-action="set-view"][data-mode="table"]').click();
  await expect(page.locator('.table-view')).toBeVisible();
  await expect(page.locator('[data-table-title]').first()).toBeVisible();

  const titleInput = page.locator('[data-table-title]').first();
  await titleInput.fill('Table edited card');
  await titleInput.evaluate((el) => el.blur());
  await expect(page.locator('.toast').filter({ hasText: 'Card renamed' })).toBeVisible();
  await expect(page.locator('[data-table-title]').first()).toHaveValue('Table edited card');

  await page.locator('[data-table-list]').first().selectOption({ index: 1 });
  await expect(page.locator('.toast').filter({ hasText: 'Card moved' })).toBeVisible();

  await page.locator('[data-table-priority]').first().selectOption('urgent');
  await expect(page.locator('[data-table-priority]').first()).toHaveValue('urgent');

  await page.locator('[data-table-sort]').selectOption('title:desc');
  await expect(page.locator('[data-table-sort]')).toHaveValue('title:desc');

  await page.locator('[data-table-group]').selectOption('priority');
  await expect(page.locator('.table-group').first()).toBeVisible();

  await page.locator('[data-action="table-columns"]').click();
  await page.locator('[data-table-col="members"]').uncheck();
  await expect(page.locator('.card-table thead th', { hasText: 'Members' })).toHaveCount(0);

  // Saved views now retain sort, grouping, and column choices.
  await page.locator('.saved-view-tab.add').click();
  await page.locator('[data-view-name]').fill('Table grouped');
  await page.locator('[data-save-view]').click();
  await page.locator('.dialog [data-close]').click();
  await page.locator('.saved-view-tab').filter({ hasText: 'All cards' }).click();
  await expect(page.locator('.table-group')).toHaveCount(0);
  await expect(page.locator('[data-table-sort]')).toHaveValue('manual');
  await page.locator('.saved-view-tab').filter({ hasText: 'Table grouped' }).click();
  await expect(page.locator('[data-table-sort]')).toHaveValue('title:desc');
  await expect(page.locator('.table-group').first()).toBeVisible();

  expect(errors).toEqual([]);
});

test('cross-board links, backlinks, and rollups', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  // Link a launch card to a card on another board.
  await page.locator('.board-tile[data-id="b_launch"]').click();
  await page.locator('.card[data-card-id="c_landing"]').click();
  await expect(page.locator('.modal')).toBeVisible();
  await page.locator('.modal [data-action="card-links"]').first().click();
  await page.locator('[data-link-search]').fill('Interactive product tour');
  await page.locator('[data-link-card]').filter({ hasText: 'Interactive product tour' }).click();
  await expect(page.locator('.modal .link-chip:not(.backlink-chip)').filter({ hasText: 'Interactive product tour' })).toBeVisible();
  await expect(page.locator('.modal .link-chip:not(.backlink-chip)').filter({ hasText: 'Website Refresh' })).toBeVisible();
  await page.locator('.modal [data-action="close-modal"]').click();

  // The linked card shows a backlink to the launch card.
  await page.keyboard.press('h');
  await page.locator('.board-tile[data-id="b_website"]').click();
  await page.locator('.card').filter({ hasText: 'Interactive product tour' }).click();
  await expect(page.locator('.modal')).toContainText('Referenced by');
  await expect(page.locator('.backlink-chip').filter({ hasText: 'Landing page hero v2' })).toBeVisible();
  await page.locator('.modal [data-action="close-modal"]').click();

  // Add a rollup field that counts linked cards.
  await page.locator('.board-head [data-action="board-menu"]').click();
  await page.getByRole('button', { name: 'Custom fields…' }).click();
  await page.locator('[data-field-name]').fill('Linked cards');
  await page.locator('[data-field-type]').selectOption('rollup');
  await page.locator('[data-rollup-include]').selectOption('links');
  await page.locator('[data-rollup-source]').selectOption('count');
  await page.locator('[data-add-field]').click();
  await page.locator('.dialog [data-close]').click();

  await page.locator('.card').filter({ hasText: 'Interactive product tour' }).click();
  await expect(page.locator('.field').filter({ hasText: 'Linked cards' }).locator('.formula-value')).toHaveText('1');

  // Checkbox properties toggle from the card and persist.
  await page.locator('.modal [data-action="close-modal"]').click();
  await page.locator('.board-head [data-action="board-menu"]').click();
  await page.getByRole('button', { name: 'Custom fields…' }).click();
  await page.locator('[data-field-name]').fill('Shipped');
  await page.locator('[data-field-type]').selectOption('checkbox');
  await page.locator('[data-add-field]').click();
  await page.locator('.dialog [data-close]').click();
  await page.locator('.card').filter({ hasText: 'Interactive product tour' }).click();
  const shipped = page.locator('.field').filter({ hasText: 'Shipped' }).locator('input[type="checkbox"]');
  await shipped.check();
  await expect(shipped).toBeChecked();
  await page.locator('.modal [data-action="close-modal"]').click();
  await page.locator('.card').filter({ hasText: 'Interactive product tour' }).click();
  await expect(page.locator('.field').filter({ hasText: 'Shipped' }).locator('input[type="checkbox"]')).toBeChecked();
  await page.locator('.modal [data-action="close-modal"]').click();

  // The rollup column appears in the table view.
  await page.locator('[data-action="set-view"][data-mode="table"]').click();
  await expect(page.locator('.card-table thead th').filter({ hasText: 'Linked cards' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('saved view templates copy to another board', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.locator('.board-tile[data-id="b_launch"]').click();
  await page.locator('.saved-view-tab.add').click();
  await page.locator('[data-view-name]').fill('Urgent table');
  await page.locator('[data-save-view]').click();

  const row = page.locator('.dialog .template-row').filter({ hasText: 'Urgent table' });
  await expect(row).toBeVisible();
  await row.locator('[data-copy-view-to]').click();
  await page.locator('.copy-view-pop [data-copy-view-board]').filter({ hasText: 'Website Refresh' }).click();
  await expect(page.locator('.toast').filter({ hasText: 'View copied to Website Refresh' })).toBeVisible();
  await page.locator('.dialog [data-close]').click();

  await page.keyboard.press('h');
  await page.locator('.board-tile[data-id="b_website"]').click();
  await expect(page.locator('.saved-view-tab').filter({ hasText: 'Urgent table' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('connected filter shows a card neighborhood', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.locator('.board-tile[data-id="b_launch"]').click();
  await page.locator('.card').filter({ hasText: 'Landing page hero v2' }).click();
  await page.locator('.modal [data-action="card-links"]').first().click();
  await page.locator('[data-link-search]').fill('Board permissions matrix');
  await page.locator('[data-link-card]').filter({ hasText: 'Board permissions matrix' }).click();
  await expect(page.locator('.modal .link-chip:not(.backlink-chip)').filter({ hasText: 'Board permissions matrix' })).toBeVisible();

  await page.locator('.modal [data-action="filter-connected"]').click();
  await expect(page.locator('.filter-chip').filter({ hasText: 'Connected: Landing page hero v2' })).toBeVisible();
  await expect(page.locator('.card').filter({ hasText: 'Board permissions matrix' })).not.toHaveClass(/is-filtered-out/);
  await expect(page.locator('.card').filter({ hasText: 'Research competitor onboarding flows' })).toHaveClass(/is-filtered-out/);

  await page.locator('.filter-chip').filter({ hasText: 'Connected: Landing page hero v2' }).click();
  await expect(page.locator('.filter-chip')).toHaveCount(0);
  await expect(page.locator('.card').filter({ hasText: 'Research competitor onboarding flows' })).not.toHaveClass(/is-filtered-out/);

  expect(errors).toEqual([]);
});

test('custom fields can show on card fronts', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.locator('.board-tile[data-id="b_launch"]').click();
  await page.locator('.board-head [data-action="board-menu"]').click();
  await page.getByRole('button', { name: 'Custom fields…' }).click();
  await page.locator('[data-field-name]').fill('Effort');
  await page.locator('[data-field-type]').selectOption('number');
  await page.locator('[data-add-field]').click();

  const row = page.locator('.dialog .template-row').filter({ hasText: 'Effort' });
  await expect(row.locator('[data-toggle-field-card]')).toHaveText(/Hidden/);
  await row.locator('[data-toggle-field-card]').click();
  await expect(row.locator('[data-toggle-field-card]')).toHaveText(/On card/);
  await page.locator('.dialog [data-close]').click();

  await page.locator('.card').filter({ hasText: 'Landing page hero v2' }).click();
  const effort = page.locator('.modal .field').filter({ hasText: 'Effort' }).locator('[data-field-value]');
  await effort.fill('5');
  await page.locator('.modal [data-action="close-modal"]').click();

  await expect(page.locator('.card').filter({ hasText: 'Landing page hero v2' }).locator('.field-badge')).toHaveText('Effort: 5');

  expect(errors).toEqual([]);
});
