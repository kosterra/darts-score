/**
 * The scenes of the start page besides the club's games, played by make.mjs:
 * a league under way, a darts evening of friends, and a training going on.
 */
import { request } from './seed.mjs';
import { playX01, playHitMissTraining } from './play.mjs';

const pause = (page, ms) => page.waitForTimeout(ms);

// short matches, so the season gets going in a few minutes
const LEAGUE_RULES = { startingScore: 301, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'Best of', numberOfLegs: 3 };

/**
 * A league of the club's players, everyone against everyone, the first
 * matchdays played through the X01 page as any league match. → its id
 */
export const playLeague = async (page, base, clubId, players, skills, random, log) => {
    const firstDay = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    const created = await request(base, '/api/leagues', {
        method: 'POST', clubId,
        body: { name: 'Winter League', description: 'Everyone against everyone, a matchday every week.', players: players.map(player => player.id), meetings: 1, everyDays: 7, firstDay, rules: LEAGUE_RULES },
    });
    const id = created.id ?? created._id;
    await request(base, `/api/leagues/${id}/start`, { method: 'POST', clubId });
    const league = await request(base, `/api/leagues/${id}`, { clubId });
    for (const match of league.matches.filter(entry => entry.day <= 3)) {
        const { game } = await request(base, `/api/leagues/${id}/matches/${match.id}/start`, { method: 'POST', clubId, body: {} });
        await page.goto(`${base}/x01/${game}`);
        await pause(page, 1500);
        await playX01(page, skills, random);
        log(`league: match ${match.id} played`);
    }
    return id;
};

/**
 * A darts evening of five friends, without an account: a few games of 301
 * through the evening's own page, the last one left going on. → the path
 * its friends follow it at (its share link)
 */
export const playEvening = async (browser, base, skills, random, log) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${base}/evening/new`);
    const names = ['Lex', 'The Hammer', 'Mia', 'Sammy', 'Lena'];
    for (const [index, name] of names.entries()) {
        const field = page.locator(`input[aria-label="Name of player ${index + 1}"]`);
        if (!await field.count()) await page.click('button:has-text("Add a player")');
        await field.fill(name);
    }
    await page.fill('input[aria-label="Name of the evening"]', 'Friday at the Red Lion');
    await page.click('button:has-text("Start the evening")');
    await page.waitForURL(/\/evening\/[^/]+$/);
    const evening = new URL(page.url()).pathname;
    const GAMES = 8;
    for (let game = 0; game < GAMES; game++) {
        await page.goto(`${base}${evening}`);
        await page.locator('button:has-text("Start the game")').waitFor();
        // 301 for a quicker evening (the evening remembers it)
        await page.locator('[aria-label="Score"] >> text=301').click({ timeout: 1000 }).catch(() => {});
        await page.click('button:has-text("Start the game")');
        await page.waitForURL(/\/quick\/x01\/[^/]+$/);
        await pause(page, 800);
        await playX01(page, skills, random, { stopAfter: game === GAMES - 1 ? 5 : Infinity });
        log(`evening: game ${game + 1} of ${GAMES}`);
    }
    // the link a friend follows the evening with, from its Share dialog
    await page.goto(`${base}${evening}`);
    await page.click('button[title="Follow the evening"]');
    const link = await page.locator('.evening-share-link').textContent();
    await context.close();
    return new URL(link).pathname;
};

/**
 * A run of Bob's 27 going on, for the picture of the trainings: kept on the
 * device until it is over, so played in the browser that takes the picture.
 */
export const startTraining = (page, base, nickname, skill, random) =>
    playHitMissTraining(page, base, 'bobs27', nickname, skill, random, { stopAfter: 14 * 3 });
