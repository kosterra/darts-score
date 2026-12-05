import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The e2e job runs in Playwright's own image, whose browser goes with one version of
// @playwright/test: after a Dependabot update of the package the image must follow, or every
// e2e run fails with "Executable doesn't exist". This says so in the unit tests already.
const root = path.join(import.meta.dirname, '../..');

describe('the Playwright image of the e2e job', () => {
    it('is the version of @playwright/test that is installed', () => {
        const lock = JSON.parse(readFileSync(path.join(root, 'app-ui/package-lock.json'), 'utf8'));
        const installed = lock.packages['node_modules/@playwright/test'].version;
        const workflow = readFileSync(path.join(root, '.github/workflows/checks.yml'), 'utf8');
        const image = workflow.match(/mcr\.microsoft\.com\/playwright:v([\d.]+)-/)?.[1];
        expect(image, `.github/workflows/checks.yml uses the Playwright image v${image}, but @playwright/test ${installed} is installed: set the image to v${installed}`).toBe(installed);
    });
});
