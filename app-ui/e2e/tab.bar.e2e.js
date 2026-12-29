import { test, expect, MOCK } from './fixtures.js';

// On a phone the tab bar takes the place of the single menu button: Home, Play and Train with
// their choices in a sheet, the club, and More for the whole menu; it steps aside while playing
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'the tab bar is for phones');
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.install-hint', 'dismissed');
        localStorage.removeItem('oche.rulesTraining.trebles');
    });
});

test('the tab bar of a phone: Play and Train open their choices, More the menu, and it steps aside in a training', async ({ page }) => {
    await page.goto('/');
    const bar = page.getByRole('navigation', { name: 'Main' });
    await expect(bar.locator('.tab-bar-item')).toHaveText(['Home', 'Play', 'Train', 'Club', 'More']);
    await expect(bar.getByRole('link', { name: 'Home' })).toHaveClass(/is-active/);
    await expect(page.locator('.up-next').first()).toBeVisible();
    await page.screenshot({ path: 'test-results/tab-bar-home.png' });

    // Play: the club's games and the competitions
    await bar.getByRole('button', { name: 'Play' }).click();
    const sheet = page.locator('.tab-sheet');
    await expect(sheet.getByRole('link')).toContainText(['X01', 'Cricket', 'Elimination', 'Around the Clock']);
    await expect(sheet.getByRole('link', { name: 'Tournaments' })).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'test-results/tab-bar-play.png' });
    await sheet.getByRole('link', { name: 'X01' }).click();
    await expect(page).toHaveURL(/\/x01$/);
    await expect(bar.getByRole('button', { name: 'Play' })).toHaveClass(/is-active/);

    // Train: the trainings
    await bar.getByRole('button', { name: 'Train' }).click();
    // with the trainings one trains most (here only one besides Around the Clock), before all the others
    await expect(sheet.getByRole('link')).toHaveText(['X01 against the bot', 'Around the Clock', /Checkout/, 'More trainings']);
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'test-results/tab-bar-train.png' });
    await sheet.getByRole('link', { name: 'More trainings' }).click();
    await expect(page).toHaveURL(/\/training\/more$/);

    // More: the whole menu in the drawer
    await bar.getByRole('button', { name: 'More' }).click();
    await expect(page.locator('.app-navigation-drawer')).toBeVisible();
    await page.keyboard.press('Escape');

    // while a training is played the bar steps aside
    await page.goto('/training/trebles');
    const cards = page.locator('.player-pick-card');
    await expect(cards.first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    if (!(await page.locator('.player-pick-card.is-chosen').count())) await cards.first().click();
    await expect(bar).toBeVisible();
    await page.getByRole('button', { name: 'Start training' }).click();
    await expect(page.locator('.rules-hitmiss')).toBeVisible();
    await expect(bar).toBeHidden();
    await page.screenshot({ path: 'test-results/tab-bar-playing.png' });
    // back to the dashboard: there again
    await page.goto('/');
    await expect(bar).toBeVisible();
});
