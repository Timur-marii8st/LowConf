import { expect, test } from '@playwright/test';
import { fixtureOrigin, isolateFixtureContext, readFixtureSubmissions } from '../fixture-harness';

test.beforeEach(async ({ context }) => {
  await isolateFixtureContext(context);
});

for (const provider of ['chatgpt', 'claude']) {
  test(`${provider} fixture records one submission per click, Enter and form submit`, async ({ page }) => {
    await page.goto(`${fixtureOrigin}/${provider}`);
    const composer = page.getByRole('textbox', { name: 'Message' });
    const text = 'Synthetic fixture canary 🧪\nSecond line';
    await composer.fill(text);

    await page.getByRole('button', { name: 'Send' }).click();
    expect(await readFixtureSubmissions(page)).toEqual([text]);

    await composer.press('Enter');
    expect(await readFixtureSubmissions(page)).toEqual([text, text]);

    await page.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
    expect(await readFixtureSubmissions(page)).toEqual([text, text, text]);
  });

  test(`${provider} fixture leaves modified or composing Enter out of the sink`, async ({ page }) => {
    await page.goto(`${fixtureOrigin}/${provider}`);
    const composer = page.getByRole('textbox', { name: 'Message' });
    await composer.fill('Synthetic input');
    await composer.press('Shift+Enter');

    await composer.dispatchEvent('compositionstart');
    await composer.press('Enter');
    await composer.dispatchEvent('compositionend');
    await composer.dispatchEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });

    expect(await readFixtureSubmissions(page)).toEqual([]);
  });

  test(`${provider} fixture sink respects capture cancellation`, async ({ page }) => {
    await page.goto(`${fixtureOrigin}/${provider}`);
    await page.locator('form').evaluate((form) => {
      form.addEventListener('submit', (event) => event.preventDefault(), true);
    });
    const composer = page.getByRole('textbox', { name: 'Message' });
    await composer.fill('Synthetic fixture blocked by capture');
    await page.getByRole('button', { name: 'Send' }).click();
    await composer.press('Enter');
    expect(await readFixtureSubmissions(page)).toEqual([]);
  });
}

test('fixture context rejects POST, unlisted HTTP and WebSocket traffic', async ({ page }) => {
  await page.goto(`${fixtureOrigin}/chatgpt`);
  const blocked = await page.evaluate(async () => {
    const rejectsFetch = async (target: string, method: string) => {
      try {
        await fetch(target, { method });
        return false;
      } catch {
        return true;
      }
    };
    const socketRejected = new Promise<boolean>((resolve) => {
      const socket = new WebSocket('ws://outside-fixture.invalid/socket');
      socket.addEventListener('open', () => { socket.close(); resolve(false); });
      socket.addEventListener('close', () => resolve(true));
      socket.addEventListener('error', () => resolve(true));
    });
    return Promise.all([
      rejectsFetch('/chatgpt', 'POST'),
      rejectsFetch('/unlisted', 'GET'),
      rejectsFetch('http://outside-fixture.invalid/', 'GET'),
      socketRejected,
    ]);
  });
  expect(blocked).toEqual([true, true, true, true]);
});
