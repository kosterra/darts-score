import { test, expect, MOCK } from './fixtures.js';
const post = (path, body = {}, method = 'POST') => fetch(`${MOCK}${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await post('/api/clubs/c1/game-rules', { games: { x01: { defaults: { setMode: 'Best of', numberOfSets: 3, legMode: 'Best of', numberOfLegs: 3 } } } }, 'PUT');
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.install-hint', 'dismissed');
        localStorage.setItem('oche.lastSetup.c1.x01', JSON.stringify({ savedAt: Date.now() + 9e9, settings: { startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'First to', numberOfSets: 1, legMode: 'First to', numberOfLegs: 1 }, playerIds: [] }));
    });
});
test.afterEach(async () => { await post('/api/clubs/c1/game-rules', {}, 'PUT'); });
// The setups say where its settings come from, the club's defaults are a quick format of their own,
// and the settings fold under their section title
test('the settings of an X01 setup: from the last game, the club default, or your own', async ({ page }) => {
    await page.goto('/x01');
    await expect(page.locator('.player-pick-card').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.setup-settings-line')).toContainText('Like your last game: 501 · Double Out · First to 1 leg');
    await page.getByRole('button', { name: 'Club default', exact: true }).click();
    await expect(page.locator('.setup-settings-line')).toContainText('Club default: 501 · Double Out · Best of 3 sets · Best of 3 legs');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: '301', exact: true }).click();
    await expect(page.locator('.setup-settings-line')).toContainText('Your own settings: 301');
    await expect(page.getByText('Starting score', { exact: true })).toBeVisible();
});

// Cricket and Elimination fold their settings the same way: closed while they are the defaults
for (const [kind, defaults, line] of [
    ['cricket', { variant: 'Cut-throat', roundLimit: 20 }, 'Club default: Cut-throat · Round limit: 20 rounds'],
    ['elimination', { targetScore: 501, gameOutMode: 'Straight Out' }, 'Club default: 501 · Straight Out'],
]) {
    test(`the settings of a ${kind} setup fold the same way, with the club default as a quick format`, async ({ page }) => {
        await page.addInitScript((type) => localStorage.removeItem(`oche.lastSetup.c1.${type}`), kind);
        await post('/api/clubs/c1/game-rules', {}, 'PUT');
        await page.goto(`/${kind}`);
        await expect(page.locator('.player-pick-card').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expect(page.locator('.setup-settings-line')).toContainText('Default: ');
        await expect(page.getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-expanded', 'false');
        await post('/api/clubs/c1/game-rules', { games: { [kind]: { defaults } } }, 'PUT');
        await page.reload();
        await expect(page.locator('.player-pick-card').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expect(page.getByRole('button', { name: 'Club default', exact: true })).toBeVisible();
        await expect(page.locator('.setup-settings-line')).toContainText(line);
        await page.getByRole('button', { name: 'Settings', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-expanded', 'true');
    });
}
