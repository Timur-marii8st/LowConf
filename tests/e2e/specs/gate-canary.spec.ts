import { expect, test } from '@playwright/test';
import { isolateFixtureContext, readFixtureSubmissions } from '../fixture-harness';
import { openFixtureGate, providers } from './gate-fixture';

const marker = 'LOVCONF_FIXTURE_A12_PREVIEW_20261203';
const draft = `Contact ${marker}@example.invalid`;

for (const provider of providers) {
  test(`fixture gate / ${provider}: MASK canary stays out of UI, audit, storage, logs and network`, async ({
    page, context,
  }) => {
    const logs: boolean[] = [];
    const traffic: boolean[] = [];
    context.on('console', (message) => logs.push(message.text().includes(marker)));
    page.on('pageerror', (error) => logs.push(error.message.includes(marker)));
    context.on('request', (request) => {
      traffic.push(request.url().includes(marker) || Boolean(request.postData()?.includes(marker))
        || Object.values(request.headers()).some((value) => value.includes(marker)));
    });
    await isolateFixtureContext(context);
    await openFixtureGate(page, provider);
    const baselineRequests = traffic.length;
    const composer = page.getByRole('textbox', { name: 'Message' });
    await composer.fill(draft);
    await page.getByRole('button', { name: 'Send' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAccessibleName('ЛовКонф предлагает замену');
    expect((await dialog.textContent())?.includes(marker)).toBe(false);
    await dialog.getByRole('button', { name: 'Применить замену' }).click();
    expect(await readFixtureSubmissions(page)).toHaveLength(0);
    await composer.press('Enter');
    expect(await readFixtureSubmissions(page)).toEqual(['Contact [EMAIL_1]']);
    expect(await page.evaluate(() => window.lovconfTestGate.events())).toEqual([
      { provider, outcome: 'MASK_APPLIED', categories: ['EMAIL'] },
      { provider, outcome: 'ALLOWED', categories: [] },
    ]);

    const hasCanary = await page.evaluate(async (needle) => {
      const storage = [
        JSON.stringify(localStorage), JSON.stringify(sessionStorage), document.cookie,
        JSON.stringify(await indexedDB.databases()), JSON.stringify(await globalThis.caches?.keys()),
      ];
      return storage.some((value) => value?.includes(needle));
    }, marker);
    expect(hasCanary).toBe(false);
    expect(logs.includes(true)).toBe(false);
    expect(traffic.includes(true)).toBe(false);
    expect(traffic).toHaveLength(baselineRequests);
  });
}
