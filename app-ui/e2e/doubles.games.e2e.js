import { test, expect, MOCK } from './fixtures.js';

// Cricket and Elimination in doubles: two teams of two (the first and third
// against the second and fourth), set up like X01 doubles, shown as teams.
const post = (path, body) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const PLAYERS = ['p1', 'p2', 'p3', 'p4'];

const pickFour = async (page) => {
    const picker = page.locator('.player-picker');
    await expect(picker.locator('.player-pick-card').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    while (await picker.locator('.player-pick-card.is-chosen').count()) await picker.locator('.player-pick-card.is-chosen').first().click();
    for (const name of ['Anna', 'Ben', 'Cleo', 'Dario']) await picker.locator('.player-pick-card', { hasText: name }).click();
};

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.removeItem('darts-score.setup.cricket');
        localStorage.removeItem('darts-score.setup.elimination');
    });
});

test.afterAll(async () => {
    await post('/__test/role', { admin: true });
});

test('Cricket in doubles: set up in teams, the marks and score shared', async ({ page }) => {
    await page.goto('/cricket');
    await pickFour(page);
    await page.getByRole('button', { name: 'Doubles', exact: true }).click();
    await expect(page.locator('.doubles-team')).toHaveText([/Anna & Cleo/, /Ben & Dario/]);
    await expect(page.getByText('Partners share their marks and score')).toBeVisible();
    await page.screenshot({ path: 'test-results/doubles-cricket-setup.png' });
    await page.getByRole('button', { name: 'Start game', exact: true }).click();
    await expect(page).toHaveURL(/\/cricket\/[^/]+$/);
    const created = await (await fetch(`${MOCK}/api/games/cricket/${page.url().split('/').pop()}`)).json();
    expect(created.doubles).toBe(true);

    // a game under way: Anna closed the 20 and scored 20, Ben missed, Cleo hit a 19
    const res = await post('/api/games/cricket', {
        variant: 'Standard', players: PLAYERS, numberOfPlayers: 4, doubles: true, isSoloGame: false,
        visits: [{ player: 'p1', darts: ['T20', 'S20', '0'] }, { player: 'p2', darts: ['0', '0', '0'] }, { player: 'p3', darts: ['S19', '0', '0'] }],
    });
    const game = await res.json();
    await page.goto(`/cricket/${game.id ?? game._id}`);
    const sides = page.locator('.x01-hero-player');
    await expect(sides).toHaveCount(2);
    await expect(sides.locator('.x01-hero-name')).toHaveText(['Anna', 'Dario']);
    await expect(sides.locator('.x01-hero-partner')).toHaveText(['with Cleo', 'with Ben']);
    await expect(sides.nth(1)).toHaveClass(/is-turn/);
    await expect(sides.locator('.result-hero-score')).toHaveText(['20', '0']);
    // a row per team on the board, the marks they share
    await expect(page.locator('.cricket-strip').first().locator('.cricket-strip-name')).toHaveText(['Anna & Cleo', 'Ben & Dario']);
    await page.locator('.x01-live-hero').screenshot({ path: 'test-results/doubles-cricket-game.png' });
});

test('Elimination in doubles: one score per team on top and in the race', async ({ page }) => {
    await page.goto('/elimination');
    await pickFour(page);
    await page.getByRole('button', { name: 'Doubles', exact: true }).click();
    await expect(page.getByText('Partners share one score')).toBeVisible();
    await page.getByRole('button', { name: 'Start game', exact: true }).click();
    await expect(page).toHaveURL(/\/elimination\/[^/]+$/);
    const created = await (await fetch(`${MOCK}/api/games/elimination/${page.url().split('/').pop()}`)).json();
    expect(created.doubles).toBe(true);

    const res = await post('/api/games/elimination', {
        targetScore: 301, gameInMode: 'Straight In', gameOutMode: 'Double Out', players: PLAYERS, numberOfPlayers: 4, doubles: true, isSoloGame: false,
        visits: [{ player: 'p1', darts: ['T20', '0', '0'] }, { player: 'p2', darts: ['S20', '0', '0'] }],
    });
    const game = await res.json();
    await page.goto(`/elimination/${game.id ?? game._id}`);
    const sides = page.locator('.x01-hero-player');
    await expect(sides).toHaveCount(2);
    await expect(sides.locator('.x01-hero-name')).toHaveText(['Cleo', 'Dario']);
    await expect(sides.locator('.result-hero-score')).toHaveText(['60', '20']);
    // Ben's team can send the whole other team back
    await expect(sides.nth(1).locator('.x01-route-leaves')).toContainText('Anna & Cleo back to 0');
    await expect(page.locator('.elimination-standings li')).toHaveCount(2);
    await expect(page.locator('.elimination-standings li').first()).toContainText('Anna & Cleo');
    await page.locator('.x01-live-hero').screenshot({ path: 'test-results/doubles-elimination-game.png' });
});
