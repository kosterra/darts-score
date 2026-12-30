import { test, expect, MOCK } from './fixtures.js';

// X01 against the bot: its face in the header moves (idle), looks at the board while it throws,
// and shows on a phone too, small beside the player's picture.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.install-hint', 'dismissed');
        localStorage.setItem('oche.x01Input', 'board');
    });
});

test('the bot\'s face: idle at the player\'s turn, throwing at its own, on a phone too', async ({ page }) => {
    await page.goto('/training/x01');
    const cards = page.locator('.player-pick-card');
    await expect(cards.first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    // the setup may restore the last player just after the check: until exactly one is chosen
    const chosen = page.locator('.player-pick-card.is-chosen');
    await expect(async () => {
        if (!(await chosen.count())) await cards.first().click();
        await expect(chosen).toHaveCount(1, { timeout: 1000 });
    }).toPass();
    await page.getByRole('button', { name: 'Start training' }).click();

    const face = page.locator('.x01-bot-avatar .bot-face');
    await expect(face).toBeVisible();
    // the player throws first: the bot waits, looking around
    await expect(face).toHaveClass(/is-idle/);
    // the two sides in line: the player's tags (Started) do not push their score below the bot's
    const top = async (selector, index) => (await page.locator(selector).nth(index).boundingBox()).y;
    for (const selector of ['.x01-hero-name', '.result-hero-score', '.x01-live-won']) {
        expect(Math.abs(await top(selector, 0) - await top(selector, 1)), selector).toBeLessThan(2);
    }
    await page.screenshot({ path: `test-results/bot-face-${test.info().project.name}.png` });

    // a visit of the player: the bot's turn, it looks at the board
    const twenty = page.locator('.dartboard-img [id="S20"]').first();
    for (let dart = 0; dart < 3; dart++) await twenty.click();
    await page.locator('#submitThrows').click();
    await expect(face).toHaveClass(/is-throwing/);
});
