import { test, expect, MOCK } from './fixtures.js';

// Casual games between clubs: a connected club that shares its players offers them in the
// game setup with their club; an admin lets a connected club add the club's own players.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: true });
    await post('/__test/connections', { connected: true });
    await page.addInitScript(() => localStorage.setItem('darts-score.activeClub', 'c1'));
});

test.afterAll(async () => { await post('/__test/connections', { connected: false }); });

test('the game setup offers the players of a connected club that shares them, with their club', async ({ page }) => {
    await page.goto('/x01');
    const more = page.getByRole('button', { name: 'Players of connected clubs (3)' });
    await expect(more).toBeVisible();
    await more.click();
    const theirs = page.getByRole('group', { name: 'Players of connected clubs' });
    await expect(theirs.locator('.player-pick-card')).toHaveCount(3);
    await expect(theirs).toContainText('Bravo Darts Club');
    await theirs.getByRole('button', { name: /Bruno/ }).click();
    await expect(page.locator('.player-order-row')).toContainText('Bruno');
    // chosen, Bruno is among the players above, with his club
    await expect(page.getByRole('group', { name: 'Players of the club' })).toContainText('Bravo Darts Club');
    await expect(theirs.locator('.player-pick-card')).toHaveCount(2);
    // a search looks through them too
    await page.getByRole('textbox', { name: 'Search players' }).fill('Bix');
    await expect(theirs.locator('.player-pick-card')).toHaveCount(1);
    await page.screenshot({ path: `test-results/connected-players-${test.info().project.name}.png`, fullPage: true });
});

test('an admin lets the connected club add the club\'s players to its games', async ({ page }) => {
    await page.goto('/my-clubs/c1');
    const connections = page.locator('#connections');
    await expect(connections).toContainText('Bravo Darts Club lets your members add its players to your games.');
    const toggle = connections.locator('#share-k1');
    await expect(toggle).not.toBeChecked();
    await connections.getByText('They may add our players to their games').click();
    await expect(toggle).toBeChecked();
    await connections.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/connected-share-${test.info().project.name}.png`, fullPage: true });
});
