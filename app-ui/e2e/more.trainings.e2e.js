import { test, expect, MOCK } from './fixtures.js';

// The trainings with their own buttons (Treble practice, Bull practice) count every dart at
// once, and Shortest leg says what is left until a finish is in reach.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await page.addInitScript(() => {
        localStorage.setItem('darts-score.activeClub', 'c1');
        localStorage.setItem('darts-score.install-hint', 'dismissed');
    });
});

const start = async (page, kind) => {
    await page.goto(`/training/${kind}`);
    const cards = page.locator('.player-pick-card');
    await expect(cards.first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    if (!(await page.locator('.player-pick-card.is-chosen').count())) await cards.first().click();
    await page.getByRole('button', { name: 'Start training' }).click();
};
const tap = (page, name) => page.locator('.rules-hitmiss').getByRole('button', { name, exact: true }).click();

test('all trainings by what they train, each with your last and best, how often and when', async ({ page }) => {
    await page.goto('/training/more');
    await expect(page.locator('.p-panel-header').getByText('All trainings', { exact: true })).toBeVisible();
    await expect(page.locator('section > h2.stats-section-title')).toHaveText(['Doubles', 'Checkout', 'Scoring', 'Accuracy', 'Match practice']);
    const card = (title) => page.locator('.rules-card').filter({ hasText: title });
    const tile = (title, key) => card(title).locator(`.rules-card-figure.is-${key} dd`);
    // the last differs from the best: both; the same: the best alone; never: Not trained yet
    await expect(tile('121 Checkout', 'last')).toHaveText('4');
    await expect(tile('121 Checkout', 'best')).toHaveText('7');
    await expect(card('121 Checkout').locator('.rules-card-foot')).toHaveText('trained 9 times · 2 days ago');
    await expect(tile('Bob\'s 27', 'last')).toHaveCount(0);
    await expect(card('Catch 40').locator('.rules-card-foot')).toHaveText('Not trained yet');
    await expect(tile('X01 against the bot', 'best')).toHaveText('58.2 avg');
    await expect(card('X01 against the bot').locator('.rules-card-foot')).toHaveText('trained 5 times · yesterday');
    // the club's best on the same settings, the user's own as their club record; the coach's training marked
    await expect(tile('121 Checkout', 'club')).toHaveText(/9$/);
    // the record's holder small in front of it, the name only on hover
    await expect(card('Bob\'s 27').locator('.rules-card-figure.is-club dt')).toHaveText('Club record');
    await expect(tile('Bob\'s 27', 'club').locator('.p-avatar')).toHaveCount(1);
    await expect(tile('121 Checkout', 'club').locator('.p-avatar')).toHaveAttribute('aria-label', 'Ben');
    // on hover, who holds it
    if (test.info().project.name === 'desktop') {
        await tile('121 Checkout', 'club').locator('.p-avatar').hover();
        await expect(page.locator('.p-tooltip')).toContainText('Ben');
        await page.screenshot({ path: `test-results/club-best-tooltip.png` });
        await page.mouse.move(0, 0);
    }
    await expect(tile('Catch 40', 'club')).toHaveText(/31 points$/);
    await expect(tile('X01 against the bot', 'club')).toHaveText(/61\.4 avg$/);
    await expect(card('121 Checkout').locator('.p-tag')).toHaveText('Coach');
    await expect(page.locator('.rules-card .p-tag')).toHaveCount(1);
    await page.screenshot({ path: `test-results/all-trainings-${test.info().project.name}.png`, fullPage: true });
    await card('Around the Clock').click();
    await expect(page).toHaveURL(/\/training\/atc$/);
});

test('Train again starts a training done before at once, set up as last time; the bot too', async ({ page }) => {
    await page.goto('/training/more');
    const card = (title) => page.locator('.rules-card').filter({ hasText: title });
    // only on what was trained: 121 Checkout yes, Catch 40 not
    await expect(card('121 Checkout').getByRole('button', { name: /Train again/ })).toBeVisible();
    await expect(card('Catch 40').getByRole('button', { name: /Train again/ })).toHaveCount(0);
    await card('121 Checkout').getByRole('button', { name: /Train again/ }).click();
    await expect(page).toHaveURL(/\/training\/checkout121$/);
    await expect(page.locator('.rules-training-live')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start training' })).toHaveCount(0);
    // the bot: worked out as on its setup, then the game opens
    await page.goto('/training/more');
    await card('X01 against the bot').getByRole('button', { name: /Train again/ }).click();
    await expect(page).toHaveURL(/\/training\/x01\/[\w-]+$/);
});

test('Treble practice: Treble, Single, Double and Miss count at once, the trebles on the tiles', async ({ page }) => {
    await start(page, 'trebles');
    await expect(page.locator('.rules-hero-target')).toHaveText('T20');
    // the curve of the treble rate: its base line from the start, so the header keeps its height
    const rate = page.locator('.rules-hero-rate .rules-progress');
    await expect(rate).toBeVisible();
    const heroHeight = async () => (await page.locator('.x01-live-hero').boundingBox()).height;
    const before = await heroHeight();
    for (const name of ['Treble', 'Single', 'Treble', 'Miss']) await tap(page, name);
    // after every dart a point: 100 %, 50 %, 67 %, 50 %, a stretch of the curve between each two
    await expect(rate.locator('.rules-progress-line')).toHaveCount(3);
    await expect(rate).toHaveAttribute('aria-label', 'Hit rate after every dart');
    expect(Math.abs(await heroHeight() - before)).toBeLessThan(1);
    await page.screenshot({ path: `test-results/trebles-rate-${test.info().project.name}.png` });
    const tiles = page.locator('.rules-hero-figures');
    await expect(tiles).toContainText('2Trebles');
    await expect(tiles).toContainText('50 %Treble rate');
    // on the number: its share, with the count quiet in brackets
    await expect(tiles).toContainText('75 % (3 / 4)On the number');
    await expect(tiles).toContainText('4 / 30Darts');
    // the darts of the visit by the names of the buttons
    await expect(page.locator('.rules-visit-dart').first()).toContainText('Miss');
});

test('a training not finished last time says so when it comes back, and a new one starts from the setup', async ({ page }) => {
    await start(page, 'trebles');
    // a fresh training says nothing
    await expect(page.locator('.rules-resumed')).toHaveCount(0);
    await tap(page, 'Treble');
    // the page opened again later: the training is back, and says when it was started
    await page.goto('/training/more');
    await page.goto('/training/trebles');
    const note = page.locator('.rules-resumed');
    await expect(note).toContainText('You are going on with the training you started');
    await expect(page.locator('.rules-hero-figures')).toContainText('1 / 30Darts');
    // a new one: asked first, as a dart was thrown, then the setup
    await note.getByRole('button', { name: 'Start a new one' }).click();
    await page.locator('.p-confirm-dialog').getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByRole('button', { name: 'Start training' })).toBeVisible();
    // going on with it instead: the note goes with the next dart
    await page.getByRole('button', { name: 'Start training' }).click();
    await tap(page, 'Miss');
    await page.reload();
    await expect(note).toBeVisible();
    await tap(page, 'Treble');
    await expect(note).toHaveCount(0);
});

test('a training not finished waits under Up next, with the days until it goes on its own', async ({ page }) => {
    // one from long ago, kept on this device before the rule came in: it gets its 10 days
    await page.addInitScript(() => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.removeItem('darts-score.autoDeleteSince');
        localStorage.setItem('oche.rulesTraining.randomcheckouts', JSON.stringify({ player: { id: 'p1', nickname: 'Anna' }, settings: { attempts: 10 }, darts: ['T20', 'S10'], startedAt: new Date(Date.now() - 53 * 864e5).toISOString() }));
    });
    await start(page, 'trebles');
    await tap(page, 'Treble');
    await page.goto('/');
    const upNext = page.locator('.p-panel').filter({ has: page.getByText('Up next', { exact: true }) });
    const trebles = upNext.locator('.up-next').filter({ hasText: 'Treble practice, not finished' });
    await expect(trebles).toContainText('Deleted automatically in 30 days');
    const checkouts = upNext.locator('.up-next').filter({ hasText: 'Random checkouts, not finished' });
    await expect(checkouts).toContainText('Training · started 53 days ago');
    await expect(checkouts).toContainText('Deleted automatically in 10 days');
    await page.screenshot({ path: `test-results/up-next-trainings-${test.info().project.name}.png`, fullPage: true });
    // a game left running says it too (the API's deletesAt)
    await expect(upNext.locator('.up-next').filter({ hasText: 'Cricket against Ben' })).toContainText('Deleted automatically in 10 days');
    // the old one deleted, asked first
    await checkouts.getByRole('button', { name: 'Delete the training' }).click();
    await page.locator('.p-confirm-dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(checkouts).toHaveCount(0);
    await expect(trebles).toBeVisible();
    // Go on: back in the training, which says when it goes
    await trebles.getByRole('button', { name: 'Go on' }).click();
    await expect(page.locator('.rules-resumed')).toContainText('Deleted automatically in 30 days.');
    await expect(page.locator('.rules-hero-figures')).toContainText('1 / 30Darts');
});

test('Singles practice: Single, Treble, Double and Miss count at once, the singles on the tiles', async ({ page }) => {
    await start(page, 'singles');
    await expect(page.locator('.rules-hero-target')).toHaveText('20');
    for (const name of ['Single', 'Treble', 'Single', 'Miss']) await tap(page, name);
    await expect(page.locator('.rules-hero-rate .rules-progress-line')).toHaveCount(3);
    const tiles = page.locator('.rules-hero-figures');
    await expect(tiles).toContainText('2Single hits');
    await expect(tiles).toContainText('50 %Single rate');
    await expect(tiles).toContainText('4 / 30Darts');
    await page.screenshot({ path: `test-results/singles-${test.info().project.name}.png` });
});

test('Treble practice against the usual treble rate: amber below it, green again at it, the usual rate dashed', async ({ page }) => {
    // three earlier attempts of the player at T20, 40 % each
    await post('/__test/rules-trainings', { scenario: 'trebles' });
    await start(page, 'trebles');
    const rate = page.locator('.rules-hero-rate .rules-progress');
    await expect(rate.locator('.rules-progress-reference')).toHaveCount(1);
    // a treble, then misses: 100 %, 50 %, 33 %, 25 % (below the 40 % from the second visit on)
    for (const name of ['Treble', 'Miss', 'Miss', 'Miss']) await tap(page, name);
    await expect(rate).toHaveAttribute('aria-label', 'Hit rate after every dart, your usual rate 40 %');
    await expect(rate.locator('.rules-progress-line.is-warn')).toHaveCount(2);
    // two trebles: 40 %, then 43 %, at and above the usual rate again
    for (const name of ['Treble', 'Treble']) await tap(page, name);
    await expect(rate.locator('.rules-progress-line').last()).toHaveClass(/is-safe/);
    await expect(rate.locator('.rules-progress-line').nth(-2)).toHaveClass(/is-safe/);
    await page.screenshot({ path: `test-results/trebles-usual-${test.info().project.name}.png` });
});

test('Bull practice to its last dart: the hit rate as the result, on the scoreboard', async ({ page }) => {
    test.setTimeout(60_000);
    await start(page, 'bulls');
    for (let dart = 0; dart < 30; dart++) await tap(page, dart % 2 ? 'Miss' : (dart % 4 ? 'Single' : 'Bullseye'));
    // saved once confirmed: the buttons of the darts make way for it
    await expect(page.locator('.rules-hitmiss')).toHaveCount(0);
    // over: on a phone the tab bar is back on the result
    if (test.info().project.name === 'phone') await expect(page.locator('.tab-bar')).toBeVisible();
    const save = page.getByRole('button', { name: 'Save the result' });
    await expect(save).toBeInViewport();
    await save.click();
    await expect(page.locator('.result-hero')).toContainText('50');
    await expect(page.locator('.result-hero')).toContainText('Hit rate');
    await expect(page.locator('.atc-row').filter({ hasText: '50 %' }).first()).toBeVisible();
});

test('Shortest leg: what is left from 501, the way out once a finish is in reach', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('oche.x01Input', 'keypad'));
    await start(page, 'shortleg');
    await expect(page.getByText('501 left', { exact: true })).toBeVisible();
    // far from a finish the ways out say which treble to stay on, as in X01
    await expect(page.locator('.x01-ways-panel')).toContainText('Aim at');
    const keypad = page.locator('.x01-keypad');
    await keypad.locator('.x01-keypad-rings').getByText('Treble', { exact: true }).click();
    await keypad.getByRole('button', { name: 'Treble 20', exact: true }).click();
    await expect(page.locator('.rules-hero-figures')).toContainText('1Darts');
});

test('Shortest leg: undo brings the visit entered last back into the fields, then takes one dart at a time', async ({ page, isMobile }) => {
    await page.addInitScript(() => localStorage.setItem('oche.x01Input', 'keypad'));
    await start(page, 'shortleg');
    const keypad = page.locator('.x01-keypad');
    const field = (index) => page.locator(`input[name="d-${index}"]`);
    await keypad.locator('.x01-keypad-rings').getByText('Treble', { exact: true }).click();
    await keypad.getByRole('button', { name: 'Treble 20', exact: true }).click();
    await keypad.locator('.x01-keypad-rings').getByText('Single', { exact: true }).click();
    await keypad.getByRole('button', { name: 'Single 19', exact: true }).click();
    await page.getByRole('button', { name: 'Enter score', exact: true }).last().click();
    await expect(field(1)).toHaveValue('');
    const undo = page.locator('button.x01-undo[aria-label="Undo dart"]:visible');
    // the visit comes back, with the dart counted as a miss
    await undo.click();
    await expect(field(1)).toHaveValue('T20');
    await expect(field(2)).toHaveValue('S19');
    await expect(field(3)).toHaveValue('0');
    // a dart of the visit in the fields: only that one
    await undo.click();
    await expect(field(3)).toHaveValue('');
    await expect(field(2)).toHaveValue('S19');
    // and the × clears any of them (where the fields have it)
    if (isMobile) return;
    await page.getByRole('button', { name: 'Clear dart 1' }).click();
    await expect(field(1)).toHaveValue('S19');
});

test('Shortest leg with the board: each dart marked where it was tapped, Enter score at any time as in X01', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('oche.x01Input', 'board'));
    await start(page, 'shortleg');
    const board = page.locator('.x01-board-plain svg').first();
    await expect(board).toBeVisible();
    const box = await board.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.2);
    await expect(page.locator('.dart-marker-pulse')).toHaveCount(1);
    // one dart in: the two not thrown count as misses
    await page.getByRole('button', { name: 'Enter score', exact: true }).last().click();
    await expect(page.locator('.rules-hero-figures').first()).toContainText('3Darts');
    await expect(page.locator('.dart-marker-pulse')).toHaveCount(0);
});

test('Shortest leg on the scoreboard: the visits leg by leg, and the figures of X01 also for a training saved before them', async ({ page }) => {
    await post('/__test/rules-trainings', { scenario: 'none' });
    const six = ['T20', 'T20', 'T20', 'T20', 'T20', 'T20'];
    const darts = [
        ...six, 'T20', 'T19', 'D12',
        'S20', 'T20', 'S20', 'T20', 'S1', 'S5', 'T20', 'T20', 'S20', 'T20', 'S20', 'S5', 'T20', 'S10', 'D20',
        // a bust at 141: T20 T20 leave 21, the third T20 is too much
        ...six, 'T20', 'T20', 'T20', 'T20', 'T19', 'D12',
    ];
    // saved with the result as it was kept before the figures of X01
    await post('/api/training/rules', { kind: 'shortleg', player: { id: 'p1' }, score: 9, settings: { legs: 3 }, darts, result: { score: 9, legs: [9, 15, 12], darts: darts.length, average: 125.3 } });
    await page.goto('/training/shortleg');
    await page.getByText('9 darts').first().click();
    const legs = page.locator('.rules-leg');
    await expect(legs).toHaveCount(3);
    await expect(legs.nth(0).locator('.rules-leg-title')).toContainText('Best leg');
    await expect(legs.nth(1).locator('.rules-leg-title')).toContainText('Checkout 110');
    await expect(legs.nth(2).locator('.rules-board-visit').nth(2)).toContainText('Bust');
    await expect(page.locator('.rules-board-facts')).toContainText('First 9 average');
    await expect(page.locator('.rules-board-facts')).toContainText('75 % (3 / 4)');
});

test('121 Checkout: a scoreboard per attempts and darts, the same score sharing a place', async ({ page }) => {
    await post('/__test/rules-trainings', {});
    const save = (player, score, settings, day) => post('/api/training/rules', { kind: 'checkout121', player: { id: player }, score, settings, createdAt: new Date(Date.UTC(2026, 9, day, 18)).toISOString() });
    // 10 attempts: two at 128 (one saved before the settings), one at 125; 30 attempts: 141; 6 darts: 124
    await save('p1', 128, { attempts: 10, darts: 9 }, 1);
    await save('p2', 128, {}, 2);
    await save('p3', 125, { attempts: 10, darts: 9 }, 3);
    await save('p1', 141, { attempts: 30, darts: 9 }, 4);
    await save('p2', 124, { attempts: 10, darts: 6 }, 5);
    await page.goto('/training/checkout121');
    await page.waitForLoadState('networkidle');

    const filters = page.locator('.rules-board-filters');
    await expect(filters.getByText('Attempts', { exact: true })).toBeVisible();
    const rows = page.locator('.atc-rows .atc-row');
    // the setup's settings first (10 attempts, 9 darts): the two at 128 both first, the next third
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0).locator('.badge-gold')).toHaveCount(1);
    await expect(rows.nth(1).locator('.badge-gold')).toHaveCount(1);
    await expect(rows.nth(2).locator('.badge-bronze')).toHaveCount(1);
    await expect(page.locator('.atc-rows')).not.toContainText('141');

    await filters.getByText('30', { exact: true }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('141');
    // the board picked here is what the next training is set up for
    if (!(await page.locator('.player-pick-card.is-chosen').count())) await page.locator('.player-pick-card').first().click();
    await expect(page.locator('.game-setup-summary')).toContainText('30 attempts');
    // nothing with 30 attempts and six darts
    await filters.getByText('6', { exact: true }).click();
    await expect(page.getByText('Nobody has played it with these settings yet.')).toBeVisible();
    await filters.getByText('10', { exact: true }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('124');
    await post('/__test/rules-trainings', {});
});

test('the last darts stay in view once a visit is over, to check the last one', async ({ page }) => {
    await start(page, 'trebles');
    await tap(page, 'Treble');
    await tap(page, 'Single');
    await tap(page, 'Miss');
    // the tiles of the visit are empty again; its darts are under them
    const last = page.locator('.rules-last-darts');
    await expect(last).toContainText('Last darts');
    await expect(last.locator('.rules-last-dart')).toHaveText(['Treble', 'Single', 'Miss']);
    await tap(page, 'Double');
    await expect(last.locator('.rules-last-dart')).toHaveText(['Treble', 'Single', 'Miss']);
    await page.screenshot({ path: `test-results/last-darts-${test.info().project.name}.png` });
});

test('Checkout ladder: a finish out of reach takes no more darts, an ended attempt stays until Enter score', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('oche.x01Input', 'keypad'));
    await start(page, 'ladder');
    const keypad = page.locator('.x01-keypad');
    const ring = (name) => keypad.locator('.x01-keypad-rings').getByText(name, { exact: true }).click();
    const key = (name) => keypad.getByRole('button', { name, exact: true }).click();
    const verdict = page.locator('.rules-attempt-verdict');
    const figures = page.locator('.rules-hero-figures').first();
    // 61: a single 1 leaves 60, still a finish with two darts
    await ring('Single');
    await key('Single 1');
    await expect(verdict).toHaveCount(0);
    // a second single 1 leaves 59 with one dart: no checkout left, no third dart
    await key('Single 1');
    await expect(verdict).toHaveText('No checkout left');
    await key('Single 1');
    await expect(page.locator('.rules-visit-fields .x01-dart-clear')).toHaveCount(2);
    // Enter score counts the last dart as a miss: the next attempt, at 61 again (the bottom rung)
    await page.getByRole('button', { name: 'Enter score', exact: true }).click();
    await expect(verdict).toHaveCount(0);
    await expect(figures).toContainText('2 / 20');
    // T15 and D8 check it out; it stays in view, checked out, until Enter score
    await ring('Treble');
    await key('Treble 15');
    await ring('Double');
    await key('Double 8');
    await expect(verdict).toHaveText('Checked out!');
    await expect(figures).toContainText('2 / 20');
    await page.screenshot({ path: `test-results/ladder-checked-out-${test.info().project.name}.png` });
    await page.getByRole('button', { name: 'Enter score', exact: true }).click();
    await expect(figures).toContainText('3 / 20');
    await expect(verdict).toHaveCount(0);
});

test('Catch 40: a finish checked out counts down to 0, and the strip of the 40 finishes shows each in the colour of its points', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('oche.x01Input', 'keypad'));
    await start(page, 'catch40');
    const keypad = page.locator('.x01-keypad');
    const ring = (name) => keypad.locator('.x01-keypad-rings').getByText(name, { exact: true }).click();
    const key = (name) => keypad.getByRole('button', { name, exact: true }).click();
    const enter = () => page.getByRole('button', { name: 'Enter score', exact: true }).click();
    const cell = (finish) => page.locator('.rules-doubles .rules-double').filter({ has: page.locator('.rules-double-name', { hasText: new RegExp(`^${finish}$`) }) });
    await expect(page.locator('.rules-doubles .rules-double')).toHaveCount(40);
    await expect(cell(61)).toHaveClass(/is-current/);
    // 61: T15 and D8, checked out with two darts: 0 left and its 3 points at once, before Enter score
    await ring('Treble');
    await key('Treble 15');
    await ring('Double');
    await key('Double 8');
    await expect(page.locator('.rules-attempt-verdict')).toHaveText('Checked out!');
    await expect(page.getByRole('button', { name: 'Enter score', exact: true })).toBeEnabled();
    await expect(page.locator('.result-hero-score')).toHaveText('0');
    await expect(page.locator('.rules-hero-figures').first()).toContainText('3Points');
    await enter();
    await expect(cell(61)).toHaveClass(/is-tone-3/);
    await expect(cell(61)).toHaveAttribute('title', '61: 3 points');
    // 62: six singles, missed
    await ring('Single');
    for (let visit = 0; visit < 2; visit++) {
        for (let dart = 0; dart < 3; dart++) await key('Single 1');
        await enter();
    }
    await expect(cell(62)).toHaveClass(/is-tone-0/);
    // the finish alone, what it took in its title
    await expect(cell(62).locator('.rules-double-value')).toHaveCount(0);
    await expect(cell(62)).toHaveAttribute('title', '62: Missed');
    await expect(cell(63)).toHaveClass(/is-current/);
    await page.screenshot({ path: `test-results/catch40-strip-${test.info().project.name}.png`, fullPage: true });
});

test('a fourth dart tapped on the board before Enter score says the visit is complete', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('oche.x01Input', 'board'));
    await start(page, 'scoring');
    const twenty = page.locator('.dartboard-img [id="S20"]').first();
    for (let dart = 0; dart < 4; dart++) await twenty.click();
    await expect(page.getByText('No more darts')).toBeVisible();
    await expect(page.locator('.rules-visit-fields .x01-dart-clear')).toHaveCount(3);
});

test('Singles practice at Random: a new single every visit, the single rate as a curve', async ({ page }) => {
    await page.goto('/training/singles');
    const cards = page.locator('.player-pick-card');
    await expect(cards.first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    if (!(await page.locator('.player-pick-card.is-chosen').count())) await cards.first().click();
    await page.getByRole('region', { name: 'Singles practice' }).getByRole('button', { name: 'Random', exact: true }).click();
    await page.getByRole('button', { name: 'Start training' }).click();
    const single = page.locator('.rules-hitmiss .rules-dart-button-dart').first();
    const first = Number(await single.textContent());
    expect(first).toBeGreaterThanOrEqual(1);
    expect(first).toBeLessThanOrEqual(20);
    for (let dart = 0; dart < 3; dart += 1) await tap(page, 'Single');
    // the next visit: another single, never the same twice in a row
    await expect(single).not.toHaveText(String(first));
    await tap(page, 'Miss');
    await expect(page.locator('.rules-hero-figures').first()).toContainText('75 %');
    await expect(page.locator('[aria-label^="Hit rate after every dart"]').first()).toBeVisible();
});

test('the Coach mode: the darts on the board, then the coach with a tip, the exercise and the dashboard', async ({ page }) => {
    await post('/__test/rules-trainings', { scenario: 'none' });
    await page.goto('/training/singles');
    const cards = page.locator('.player-pick-card');
    await expect(cards.first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    if (!(await page.locator('.player-pick-card.is-chosen').count())) await cards.first().click();
    // the mode across the setup, with what it does
    await page.getByRole('button', { name: 'Coach', exact: true }).click();
    await expect(page.getByText('Coach: you tap on the board where each dart landed')).toBeVisible();
    await page.getByRole('button', { name: 'Start training' }).click();

    // the board instead of the buttons; a miss beside the 20 in every visit, in turn the first, second and third dart, left and right
    await expect(page.locator('.rules-hitmiss')).toHaveCount(0);
    const field = (id) => page.locator(`.dartboard-img [id="${id}"]`).first();
    const enter = page.locator('button:visible', { hasText: 'Enter score' });
    for (let visit = 0; visit < 10; visit += 1) {
        for (let dart = 0; dart < 3; dart += 1) await field(dart === visit % 3 ? (visit % 2 ? 'S1' : 'S5') : 'S20').click();
        // a visit is entered as a whole, as with the board in a game (the last one ends the training)
        if (visit < 9) await enter.click();
    }
    await page.getByRole('button', { name: 'Save the result' }).click();

    const coach = page.locator('.coach-card');
    await expect(coach).toContainText('Your darts go off to both sides');
    await expect(coach).toContainText('33 % of your darts landed beside the 20: 5 on the left, 5 on the right.');
    await expect(coach.locator('.coach-sides dd')).toHaveText(['5', '5', '0', '0']);
    await expect(coach.locator('.dart-markers > *')).not.toHaveCount(0);
    await page.screenshot({ path: `test-results/coach-card-${test.info().project.name}.png`, fullPage: true });

    // the exercise: the setup as it says, 60 darts in the Coach mode
    await expect(coach).toContainText('Singles practice · 20 · 60 darts · Coach');
    await coach.getByRole('button', { name: 'Practise it' }).click();
    await expect(page.locator('.coach-card')).toHaveCount(0);
    await expect(page.getByText('Singles practice · 20 · 60 darts · Coach', { exact: false }).first()).toBeVisible();

    // the dashboard: the coach picks it as the thing to work on
    await page.goto('/');
    const widget = page.locator('.p-panel').filter({ has: page.getByText('Your coach', { exact: true }) });
    await expect(widget).toContainText('Your darts go off to both sides');
    await page.screenshot({ path: `test-results/coach-widget-${test.info().project.name}.png`, fullPage: true });
});

test('Scoring: the average after every visit as a curve; in the Coach mode the coach says when to switch', async ({ page }) => {
    await post('/__test/rules-trainings', { scenario: 'none' });
    await page.goto('/training/scoring');
    const cards = page.locator('.player-pick-card');
    await expect(cards.first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    if (!(await page.locator('.player-pick-card.is-chosen').count())) await cards.first().click();
    await page.getByRole('button', { name: 'Coach', exact: true }).click();
    await page.getByRole('button', { name: 'Start training' }).click();

    // only the board, no keypad; a visit is entered with Enter score
    await expect(page.locator('.x01-input-switch')).toHaveCount(0);
    const enter = page.locator('button:visible', { hasText: 'Enter score' });
    const field = (id) => page.locator(`.dartboard-img [id="${id}"]`).first();
    // three good visits, three poor ones beside the 20, then four good ones
    const visits = [...Array(3).fill(['S20', 'S20', 'S20']), ...Array(3).fill(['S5', 'S1', 'S5']), ...Array(4).fill(['S20', 'S20', 'S20'])];
    for (const [index, visit] of visits.entries()) {
        for (const dart of visit) await field(dart).click();
        if (index === 0) {
            // not counted until Enter score: the darts on the board, a fourth one refused
            await field('S20').click();
            await expect(page.getByText('No more darts')).toBeVisible();
        }
        if (index < visits.length - 1) await enter.click();
        if (index === 4) {
            await expect(page.locator('.rules-hero-rate .rules-progress')).toHaveAttribute('aria-label', 'Average after every visit');
            await page.screenshot({ path: `test-results/scoring-curve-${test.info().project.name}.png`, fullPage: true });
        }
    }
    await page.getByRole('button', { name: 'Save the result' }).click();

    const coach = page.locator('.coach-card');
    await expect(coach).toContainText('When to switch');
    await expect(coach).toContainText('Visits 4 to 6 scored 11.0 on average, against 45.3 over the training.');
    await page.screenshot({ path: `test-results/scoring-coach-${test.info().project.name}.png`, fullPage: true });
});
