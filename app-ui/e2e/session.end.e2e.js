import { test, expect, MOCK } from './fixtures.js';

// A session that ran out answers several requests with 401, some only after the login is
// shown; logging in again opens the page the session ended on, never an empty page.
const post = (path, body = {}) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test.skip(({ isMobile }) => isMobile, 'once is enough: the session is the same at every width');

test('logging in again after the session ran out opens a page, not an empty one', async ({ page }) => {
    await post('/__test/logged-out', { loggedOut: false });
    await post('/__test/role', { admin: false });
    await page.addInitScript(() => { localStorage.setItem('darts-score.activeClub', 'c1'); localStorage.setItem('darts-score.install-hint', 'dismissed'); });
    await page.goto('/games');
    await expect(page.locator('.app-content h1, .app-content .p-panel').first()).toBeVisible();

    // the session is gone: every request of the club answers 401; the logout of the second
    // answer comes late, when the login is shown already
    await page.route(/\/api\/(?!auth\/)/, route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'Please log in.' }) }));
    let logouts = 0;
    await page.route('**/api/auth/logout', async (route) => {
        logouts += 1;
        if (logouts > 1) await new Promise(resolve => setTimeout(resolve, 1500));
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: 'Logged out.' }) });
    });
    await post('/__test/logged-out', { loggedOut: true });
    // a page with several requests at once, as when a tab comes back after the laptop slept
    await page.locator('.app-navigation a[href="/club"], nav a[href="/club"]').first().click();
    await expect(page.locator('#login-email')).toBeVisible();
    // the late logout comes while the login is shown
    await page.waitForTimeout(2000);

    await page.unroute(/\/api\/(?!auth\/)/);
    await page.unroute('**/api/auth/logout');
    await page.route('**/api/auth/login', async (route) => {
        await post('/__test/logged-out', { loggedOut: false });
        await route.continue();
    });
    await page.locator('#login-email').fill('test@example.com');
    await page.locator('#login-password input, input#login-password').first().fill('secret-password');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page.locator('.app-content h1').first()).toBeVisible();
    await expect(page).not.toHaveURL(/\/login/);
});
