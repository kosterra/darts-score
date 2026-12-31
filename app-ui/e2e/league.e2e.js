import { test, expect, MOCK } from './fixtures.js';

// Leagues: an admin sets one up and starts it, then moves a match and a matchday and
// decides a match; the table counts it.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.skip(({ isMobile }) => isMobile, 'once is enough: the schedule and the decisions are the same at every width');

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: true });
    await page.addInitScript(() => localStorage.setItem('darts-score.activeClub', 'c1'));
});

test('an admin sets up a league and starts it', async ({ page }) => {
    await post('/__test/leagues', { scenario: 'none' });
    await page.goto('/leagues');
    await expect(page.getByText('No league yet: set up the first one.')).toBeVisible();
    await page.getByRole('link', { name: 'New league' }).click();
    await page.locator('#league-name').fill('Spring League');
    await page.locator('.p-multiselect').click();
    const items = page.locator('.p-multiselect-item');
    for (let index = 0; index < 4; index += 1) await items.nth(index).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Twice' }).click();
    await expect(page.locator('.league-plan')).toContainText('4 players: 6 matches each, on 6 matchdays');
    await page.screenshot({ path: `test-results/league-editor-${test.info().project.name}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Start the league' }).click();

    await expect(page).toHaveURL(/\/leagues\/l\d+$/);
    await expect(page.locator('.league-table tbody tr')).toHaveCount(4);
    await expect(page.locator('.league-day-nav')).toContainText('Matchday 1 of 6');
    await expect(page.locator('.league-matches').last().locator('.bracket-match')).toHaveCount(2);
});

test('a league of Cricket: the game once, its variant, no legs in the table', async ({ page }) => {
    await post('/__test/leagues', { scenario: 'none' });
    await page.goto('/leagues/new');
    await page.locator('#league-name').fill('Cricket League');
    await page.locator('.p-multiselect').click();
    const items = page.locator('.p-multiselect-item');
    for (let index = 0; index < 4; index += 1) await items.nth(index).click();
    await page.keyboard.press('Escape');
    await page.getByRole('group', { name: 'Game' }).getByText('Cricket').click();
    await page.getByRole('group', { name: 'Variant' }).getByText('Cut-throat').click();
    await page.screenshot({ path: `test-results/league-editor-cricket-${test.info().project.name}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Start the league' }).click();

    await expect(page).toHaveURL(/\/leagues\/l\d+$/);
    const { leagues } = await (await fetch(`${MOCK}/api/leagues`)).json();
    expect(leagues[0]).toMatchObject({ game: 'cricket', rules: { variant: 'Cut-throat' } });
    await expect(page.locator('.league-table thead')).not.toContainText('+/−');
    await expect(page.locator('.hero-facts')).toContainText('Cricket, Cut-throat');
    await expect(page.locator('.league-columns')).toContainText('2 points for a win; then the match between them.');
    await page.screenshot({ path: `test-results/league-cricket-${test.info().project.name}.png`, fullPage: true });
});

test('the admins move matches and matchdays and decide matches', async ({ page }) => {
    await post('/__test/leagues', { scenario: 'running' });
    const { leagues } = await (await fetch(`${MOCK}/api/leagues`)).json();
    await page.goto(`/leagues/${leagues[0].id}`);

    // the first matchday is played: the second is the current one, one of five sits out
    await expect(page.locator('.league-day-nav')).toContainText('Matchday 2 of 5');
    await expect(page.getByText('sits out this matchday.')).toBeVisible();
    await expect(page.locator('.league-table tbody tr').first().locator('td').nth(2)).toHaveText('1');
    await page.screenshot({ path: `test-results/league-page-${test.info().project.name}.png`, fullPage: true });

    // a match postponed
    const matches = page.locator('.league-columns .league-matches .bracket-match');
    await matches.first().click();
    const dialog = page.locator('.tournament-dialog');
    await expect(dialog.getByText('Move the match')).toBeVisible();
    // the 15th of next month in the date picker
    await dialog.locator('.p-calendar input').click();
    await page.locator('.p-datepicker-next').click();
    await page.locator('.p-datepicker-calendar td:not(.p-datepicker-other-month) span', { hasText: /^15$/ }).click();
    await dialog.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(page.locator('.league-columns .league-match').first()).toContainText('Moved to');
    const moved = (await (await fetch(`${MOCK}/api/leagues/${leagues[0].id}`)).json()).matches.find(match => match.date);
    expect(new Date(moved.date).getDate()).toBe(15);

    // a walkover: counted in the table
    await matches.nth(1).click();
    await dialog.locator('.tournament-decide .p-button').first().click();
    await dialog.getByRole('button', { name: 'Wins' }).click();
    await expect(page.locator('.league-columns .league-matches .bracket-match').nth(1).locator('.is-winner')).toHaveCount(1);

    // the whole matchday moved
    await page.getByRole('button', { name: 'Move the matchday' }).click();
    await expect(page.getByText('Move matchday 2')).toBeVisible();
    await page.locator('.tournament-dialog').getByRole('button', { name: 'Move', exact: true }).click();
    await expect(page.locator('.tournament-dialog')).toHaveCount(0);

    // the next matchday
    await page.getByRole('button', { name: 'Later matchday' }).click();
    await expect(page.locator('.league-day-nav')).toContainText('Matchday 3 of 5');
});

test('a league between clubs: the invited club\'s admin enters its players, the host runs it', async ({ page }) => {
    await post('/__test/leagues', { scenario: 'shared-draft' });
    await page.goto('/leagues');
    await expect(page.locator('.tournament-row')).toContainText('with Bravo Darts Club');
    await page.locator('.tournament-row').first().click();
    await expect(page.locator('.hero-header')).toContainText('League between clubs');
    // run by the host: no Change, no Start for the invited club's admin
    await expect(page.getByRole('link', { name: 'Change' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start the league' })).toHaveCount(0);
    await expect(page.getByText('Waiting for Test Club to enter their players.')).toBeVisible();
    await page.getByRole('combobox', { name: 'Your players' }).or(page.locator('.league-players')).first().click();
    const items = page.locator('.p-multiselect-item');
    for (let index = 0; index < 2; index += 1) await items.nth(index).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Waiting for Test Club to enter their players.')).toHaveCount(0);
    await expect(page.locator('.tournament-entries li')).toHaveCount(5);
    await expect(page.locator('.tournament-entries')).toContainText('Bravo Darts Club');
    await page.screenshot({ path: `test-results/league-shared-draft-${test.info().project.name}.png`, fullPage: true });
});

test('a league between clubs the club hosts: each player with their club in the table', async ({ page }) => {
    await post('/__test/leagues', { scenario: 'shared-running' });
    const { leagues } = await (await fetch(`${MOCK}/api/leagues`)).json();
    await page.goto(`/leagues/${leagues[0].id}`);
    await expect(page.locator('.league-table tbody tr')).toHaveCount(5);
    await expect(page.locator('.league-table')).toContainText('Bravo Darts Club');
    await expect(page.getByRole('link', { name: 'Change' })).toBeVisible();
    await page.screenshot({ path: `test-results/league-shared-running-${test.info().project.name}.png`, fullPage: true });
});
