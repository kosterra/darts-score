import { test, expect, MOCK } from './fixtures.js';

// In December the dashboard and My club tell about the look back at the year; each banner
// closes with its cross and stays closed (until next year's).
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('the year banners, on both dashboards and closed', async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await page.clock.install({ time: new Date('2026-12-05T10:00:00') });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.installHint.dismissed', '1');
    });

    await page.goto('/');
    const mine = page.getByRole('region', { name: 'Your year in darts' });
    await expect(mine).toContainText('Your year in darts 2026 is here');
    await mine.screenshot({ path: `test-results/year-banner-${test.info().project.name}.png` });
    await mine.getByRole('button', { name: 'Close' }).click();
    await expect(mine).toHaveCount(0);

    await page.goto('/club');
    const club = page.getByRole('region', { name: 'The club\'s year' });
    await expect(club).toContainText('The club\'s year 2026 is here');
    await expect(club.getByRole('link', { name: 'Look back' })).toHaveAttribute('href', '/club/year');
    await club.screenshot({ path: `test-results/club-year-banner-${test.info().project.name}.png` });
    await club.getByRole('button', { name: 'Close' }).click();
    await expect(club).toHaveCount(0);

    // closed stays closed
    await page.goto('/');
    await expect(page.locator('.dashboard-header')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your year in darts' })).toHaveCount(0);
});
