import { test, expect, MOCK } from './fixtures.js';

// The way up above a page: back to the page it was opened from, named after it, and that page as it was
// left; opened otherwise (a link, a reload) it leads to the page's parent.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.install-hint', 'dismissed');
    });
});

test('a player leads up to the players; their own page, My statistics, up to the dashboard', async ({ page }) => {
    await page.goto('/players/p2');
    await expect(page.locator('.up-link')).toHaveText('Players');
    await post('/__test/role', { admin: false });
    try {
        await page.goto('/players/p1');
        await expect(page.locator('.up-link')).toHaveText('Dashboard');
    } finally {
        await post('/__test/role', { admin: true });
    }
});

test('a page opened from the dashboard leads back to it by name; reloaded, to its parent', async ({ page }) => {
    await post('/__test/role', { admin: false });
    await page.goto('/');
    await page.getByRole('link', { name: 'The club\'s year' }).click();
    await expect(page).toHaveURL(/\/club\/year/);
    const up = page.locator('.up-link');
    await expect(up).toHaveText('Dashboard');
    await up.click();
    await expect(page).toHaveURL(/\/$/);
    await page.goForward();
    await page.reload();
    await expect(up).toHaveText('My club');
    await up.click();
    await expect(page).toHaveURL(/\/club$/);
});

test.afterEach(async () => {
    await post('/__test/role', { admin: true });
});
