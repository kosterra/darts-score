import { test, expect, MOCK } from './fixtures.js';

// Arranging one's own dashboard: the panel of what can be added is at the bottom of the window. On a
// wide screen a widget is dragged from it straight to its place; Add puts a section at the top of what
// is in view with its title ready to type, and the title stands over its widgets once done. The panel
// filters by whose the widgets are; on a phone its widgets are added with Add.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.install-hint', 'dismissed');
    });
});

const handles = (page) => page.locator('.dashboard-grid .dashboard-tile-handle');

test('a widget dragged in from the panel lands where it is let go; a section added gets its title typed', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the panel to drag from is on a wide screen');
    await page.goto('/');
    await page.getByRole('button', { name: 'Arrange' }).click();
    const panel = page.locator('.dashboard-dock');
    await expect(panel).toBeVisible();

    // Most 180s dragged onto the left half of the first widget: it comes first
    const item = panel.locator('.dashboard-add-item').filter({ has: page.getByText('Most 180s', { exact: true }) });
    const first = page.locator('.dashboard-grid .dashboard-tile').first();
    await item.scrollIntoViewIfNeeded();
    const from = await item.boundingBox();
    const to = await first.boundingBox();
    await page.mouse.move(from.x + 40, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 30, to.y + 40, { steps: 12 });
    await page.mouse.move(to.x + 20, to.y + 30, { steps: 4 });
    await page.mouse.up();
    await expect(handles(page).first()).toContainText('Most 180s');
    await expect(panel.locator('.dashboard-add-item').filter({ has: page.getByText('Most 180s', { exact: true }) })).toHaveCount(0);

    // let go outside the dashboard: nothing added
    const activity = panel.locator('.dashboard-add-item').filter({ has: page.getByText('Activity', { exact: true }) });
    await activity.scrollIntoViewIfNeeded();
    const box = await activity.boundingBox();
    const count = await page.locator('.dashboard-grid .dashboard-tile').count();
    await page.mouse.move(box.x + 40, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 120, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('.dashboard-grid .dashboard-tile')).toHaveCount(count);

    // a section with Add: at the top of what is in view, its title ready to type
    await panel.getByRole('button', { name: 'Add Section' }).click();
    const title = page.getByLabel('Name of the section');
    await expect(title).toBeFocused();
    await title.fill('Mein Training');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('.dashboard-section .fold-section-title > span').first()).toHaveText('Mein Training');
    // arranging again keeps the title typed for it
    await page.getByRole('button', { name: 'Arrange' }).click();
    await expect(page.getByLabel('Name of the section')).toHaveValue('Mein Training');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('.dashboard-section .fold-section-title > span').first()).toHaveText('Mein Training');
});

test('the panel filters the widgets by whose they are; Add puts one on the dashboard', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Arrange' }).click();
    const panel = page.locator('.dashboard-dock');
    // on a phone the panel starts folded to its bar
    if (await panel.getByRole('button', { name: /Add to the dashboard/ }).getAttribute('aria-expanded') === 'false') await panel.getByRole('button', { name: /Add to the dashboard/ }).click();
    await panel.getByText('Yours', { exact: true }).first().click();
    await expect(panel.getByRole('button', { name: 'Add Activity' })).toHaveCount(0);
    await panel.getByRole('button', { name: 'Add Your head to head' }).click();
    await expect(handles(page).filter({ hasText: 'Your head to head' })).toHaveCount(1);
    await expect(page.locator('.dashboard-grid')).toContainText('Toughest opponent');
});
