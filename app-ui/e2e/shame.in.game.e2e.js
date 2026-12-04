import { test, expect, MOCK } from './fixtures.js';

// Next to a player in a game only the shame badges the game is about: in X01 against someone
// Bed and Breakfast and Cold Spell (a losing streak), alone at the board Bed and Breakfast only.
// The mock's Hall of Shame: p3 holds Bed and Breakfast and Cold Spell.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const x01 = (players) => post('/api/games/x01', { players, startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'Best of', numberOfLegs: 3, currentPlayerTurn: players[0], startingPlayerLeg: players[0], startingPlayerSet: players[0], gameIsRunning: true, visits: [] }).then(res => res.json());

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.install-hint', 'dismissed');
    });
});

test('X01 against someone: the shame of the game and of losing', async ({ page }) => {
    const game = await x01(['p3', 'p1']);
    await page.goto(`/x01/${game.id}`);
    const shames = page.locator('.x01-hero-player').first().locator('.x01-shame [role="img"]');
    await expect(shames).toHaveCount(2);
    await expect(shames.nth(0)).toHaveAttribute('aria-label', 'Bed and Breakfast');
    await expect(shames.nth(1)).toHaveAttribute('aria-label', 'Cold Spell');
});

test('X01 alone: nothing about losing', async ({ page }) => {
    const game = await x01(['p3']);
    await page.goto(`/x01/${game.id}`);
    const shames = page.locator('.x01-hero-player').first().locator('.x01-shame [role="img"]');
    await expect(shames).toHaveCount(1);
    await expect(shames.first()).toHaveAttribute('aria-label', 'Bed and Breakfast');
});
