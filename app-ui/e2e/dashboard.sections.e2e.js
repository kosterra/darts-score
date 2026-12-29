import { test, expect, MOCK } from './fixtures.js';

// My club in sections (the club default): each under its title, foldable, and folded it stays so
// on this device, with a line naming its widgets.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.install-hint', 'dismissed');
    });
});

test('My club in sections: a section folds, says what is in it, and stays folded', async ({ page }) => {
    await page.goto('/club');
    const titles = page.locator('.dashboard-section .fold-section-title > span');
    await expect(titles.first()).toBeVisible();
    // the sections whose widgets all have nothing to show yet are left out (Statistics in the mock)
    await expect(titles).toHaveText(['Club', 'Games', 'Training', 'Leaderboards']);
    const training = page.locator('.dashboard-section').filter({ has: page.getByText('Training', { exact: true }) });
    await expect(training).toContainText('Bob\'s 27');
    await training.getByRole('button', { name: 'Hide: Training' }).click();
    await expect(training).toContainText('Recent trainings');
    await expect(training.locator('.dashboard-cell')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.dashboard-section').filter({ has: page.getByText('Training', { exact: true }) }).getByRole('button', { name: 'Show: Training' })).toBeVisible();
});
