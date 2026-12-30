import { test, expect, MOCK } from './fixtures.js';

// Scram is played by two exactly: the stopper closes, the scorer scores on what is still open.
// Baseball scores the inning's number and the bullseye as a home run.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.install-hint', 'dismissed');
        localStorage.setItem('oche.x01Input', 'keypad');
    });
});

const setup = async (page, kind, count) => {
    await page.goto(`/play/${kind}`);
    const cards = page.locator('.player-pick-card');
    await expect(cards.first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    while (await page.locator('.player-pick-card.is-chosen').count()) await page.locator('.player-pick-card.is-chosen').first().click();
    for (let i = 0; i < count; i++) await cards.nth(i).click();
};
const throwVisit = async (page, fields) => {
    const keypad = page.locator('.x01-keypad');
    for (const field of fields) {
        if (field === '0') await keypad.getByRole('button', { name: 'Miss', exact: true }).click();
        else if (field === 'D25') await keypad.getByRole('button', { name: 'Bullseye, 50', exact: true }).click();
        else {
            const name = { S: 'Single', D: 'Double', T: 'Treble' }[field[0]];
            if (field[0] !== 'S') await keypad.locator('.x01-keypad-rings').getByText(name, { exact: true }).click();
            await keypad.getByRole('button', { name: `${name} ${field.slice(1)}`, exact: true }).click();
        }
    }
    await page.locator('#submitThrows').click();
};

test('All games: the classics first, each card with your wins, when you last played and Play again', async ({ page }) => {
    const day = 24 * 60 * 60 * 1000;
    await page.route(/\/api\/stats\/player\/p\d+$/, async (route) => {
        const response = await route.fetch();
        const stats = await response.json();
        await route.fulfill({ response, json: { ...stats, playedGames: { ...stats.playedGames, x01: 12 }, wonGames: { ...stats.wonGames, x01: 5 }, kpis: { ...stats.kpis, rules: { killer: { games: 3, wins: 1 } } }, lastPlayed: { x01: new Date(Date.now() - day).toISOString(), rules: { killer: new Date(Date.now() - 3 * day).toISOString() } } } });
    });
    await page.goto('/play');
    await expect(page.locator('section > h2.stats-section-title')).toHaveText(['The classics', 'More games']);
    const card = (title) => page.locator('.rules-card').filter({ has: page.locator('.rules-card-link', { hasText: new RegExp(`^${title}$`) }) });
    const tile = (title, key) => card(title).locator(`.rules-card-figure.is-${key} dd`);
    await expect(tile('X01', 'won')).toHaveText('5 of 12');
    await expect(tile('X01', 'rate')).toHaveText('42 %');
    await expect(card('X01').locator('.rules-card-foot > span').first()).toHaveText('played yesterday');
    await expect(tile('Killer', 'won')).toHaveText('1 of 3');
    // the club's leader in gold, with their avatar, who on hover; on a game not played yet too
    await expect(tile('X01', 'club').locator('.tabular-nums')).toHaveText('18 wins');
    await expect(card('X01').locator('.rules-card-figure.is-club dt')).toHaveText('Club leader');
    await expect(tile('Killer', 'club').locator('.tabular-nums')).toHaveText('4 wins');
    await expect(tile('Cricket', 'club').locator('.tabular-nums')).toHaveText('7 wins');
    await expect(card('Cricket').locator('.rules-card-avatar')).toHaveAttribute('data-pr-tooltip', 'You · won 7 of 10');
    await card('X01').locator('.rules-card-avatar').hover();
    await expect(page.locator('.p-tooltip')).toContainText('Ben · won 18 of 30');
    // how many play it, short beside the title, the words on hover
    await expect(card('X01').locator('.rules-card-players')).toHaveText('2–4');
    await expect(card('X01').locator('.rules-card-players')).toHaveAttribute('title', '2 to 4 players');
    await expect(card('Scram').locator('.rules-card-players')).toHaveText('2');
    // never played: no figures, Not played yet
    await expect(card('Golf').locator('.rules-card-figure')).toHaveCount(0);
    await expect(card('Golf').locator('.rules-card-foot > span').first()).toHaveText('Not played yet');
    // Play again on the games with a favourite: X01 and Cricket here
    await expect(page.getByRole('button', { name: /^Play again/ })).toHaveCount(2);
    await expect(card('Killer').getByRole('button', { name: /Play again/ })).toHaveCount(0);
    // what it starts, on the card: against whom and with which settings
    await expect(card('Cricket').locator('.rules-card-again')).toHaveText('against Cleo, Dario · Standard');
    await expect(card('X01').locator('.rules-card-again')).toHaveText('against Ben · 501 · Double Out · Best of 5 legs');
    await page.screenshot({ path: `test-results/games-figures-${test.info().project.name}.png`, fullPage: true });
    await card('Killer').click();
    await expect(page).toHaveURL(/\/play\/killer$/);
    // Play again starts the favourite at once
    await page.goBack();
    await card('X01').getByRole('button', { name: /Play again/ }).click();
    await expect(page).toHaveURL(/\/x01\/x9$/);
});

test('Scram: two players only; a closed number scores nothing for the scorer', async ({ page }) => {
    await setup(page, 'scram', 3);
    await expect(page.getByText('This game is played by 2 players.')).toBeVisible();
    await page.locator('.player-pick-card').nth(2).click();
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('.x01-live-hero')).toContainText('Stopper: closing');
    await throwVisit(page, ['S20', 'T19', 'D18']);
    // 20 is closed: only the treble 17 scores
    await throwVisit(page, ['T20', 'T17', '0']);
    await expect(page.locator('.x01-live-hero')).toContainText('51');
    await expect(page.locator('.x01-live-hero')).toContainText('Close: 17 · 16 · 15 · Bull');
    // the numbers in view as on the cricket board: 20, 19 and 18 crossed out, the rest open
    await expect(page.locator('.scram-numbers-list:visible .scram-number.is-closed')).toHaveCount(3);
    await expect(page.locator('.scram-numbers-list:visible .scram-number:not(.is-closed)')).toHaveCount(4);
    // the stopper's darts being entered close in gold
    await page.locator('.x01-keypad').getByRole('button', { name: 'Single 17', exact: true }).click();
    await expect(page.locator('.scram-numbers-list:visible .scram-number.is-new')).toHaveText('17');
    await page.screenshot({ path: `/tmp/claude-1000/-home-kostera-dev-darts-score/ce8cb453-b13d-4f4e-b1e2-6317907feace/scratchpad/scram-numbers-${test.info().project.name}.png` });
});

test('Baseball: the inning\'s number scores a run per ring, the bullseye a home run', async ({ page }) => {
    await setup(page, 'baseball', 2);
    await page.getByRole('button', { name: 'Start game' }).click();
    await throwVisit(page, ['T1', 'S1', 'D25']);
    await expect(page.locator('.x01-live-hero')).toContainText('8');
    await expect(page.locator('.x01-live-hero')).toContainText('1 home run');
});
