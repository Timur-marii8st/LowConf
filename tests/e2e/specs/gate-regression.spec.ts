import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_POLICY } from '../../../packages/policy/src/index.ts';
import { isolateFixtureContext, readFixtureSubmissions } from '../fixture-harness';
import { degradedLabel, openFixtureGate, providers, readyLabel } from './gate-fixture';

const warning = 'Review connection to sandbox-a12.internal';
const maskable = 'Contact fixture-a12@example.invalid';
const masked = 'Contact [EMAIL_1]';
const blocked = 'password=lovconf-fixture-A12-noncredential';
const warnTitle = 'Предупреждение ЛовКонф';
const maskTitle = 'ЛовКонф предлагает замену';
const blockTitle = 'Отправка заблокирована';

function controls(page: Page) {
  return {
    composer: page.getByRole('textbox', { name: 'Message' }),
    send: page.getByRole('button', { name: 'Send' }),
    confirm: page.getByRole('button', { name: 'Подтвердить отправку' }),
    dialog: page.getByRole('dialog'),
    mask: page.getByRole('button', { name: 'Применить замену' }),
  };
}

test.beforeEach(async ({ context }) => {
  await isolateFixtureContext(context);
});

for (const provider of providers) {
  test.describe(`fixture gate / ${provider}`, () => {
    test.beforeEach(async ({ page }) => {
      await openFixtureGate(page, provider);
      await expect(page.getByRole('status')).toHaveText(readyLabel);
    });

    test('ALLOW: click and Enter each dispatch once', async ({ page }) => {
      const { composer, send } = controls(page);
      await composer.fill('Safe fixture click');
      await send.click();
      await composer.fill('Safe fixture keyboard');
      await composer.press('Enter');
      expect(await readFixtureSubmissions(page)).toEqual(['Safe fixture click', 'Safe fixture keyboard']);
    });

    test('ALLOW: native form requestSubmit dispatches once', async ({ page }) => {
      const { composer } = controls(page);
      await composer.fill('Safe fixture form');
      await page.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
      await expect.poll(async () => (await readFixtureSubmissions(page)).length).toBe(1);
      expect(await readFixtureSubmissions(page)).toEqual(['Safe fixture form']);
    });

    test('Shift+Enter and IME Enter do not dispatch', async ({ page }) => {
      const { composer, dialog } = controls(page);
      await composer.fill(blocked);
      await composer.press('Shift+Enter');
      await composer.dispatchEvent('compositionstart');
      await composer.press('Enter');
      await composer.dispatchEvent('compositionend');
      await composer.dispatchEvent('keydown', {
        key: 'Enter', isComposing: true, bubbles: true, cancelable: true,
      });
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      await expect(dialog).toHaveCount(0);
    });

    test('BLOCK cancels the submit and has no confirmation action', async ({ page }) => {
      const { composer, dialog, send } = controls(page);
      await composer.fill(blocked);
      await send.click();
      await expect(dialog).toHaveAccessibleName(blockTitle);
      await expect(dialog.getByRole('button')).toHaveCount(1);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      expect(await page.evaluate(() => window.lovconfTestGate.events())).toEqual([
        { provider, outcome: 'BLOCKED', categories: ['PASSWORD'] },
      ]);
    });

    test('WARN: synthetic confirmation is rejected, trusted click dispatches once', async ({ page }) => {
      const { composer, confirm, send, dialog } = controls(page);
      await composer.fill(warning);
      await send.click();
      await expect(dialog).toHaveAccessibleName(warnTitle);
      await confirm.evaluate((button: HTMLButtonElement) => button.click());
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      await expect(confirm).toBeVisible();
      await confirm.evaluate((button) => {
        button.addEventListener('click', (event) => {
          document.body.dataset.confirmActivation = String(event.isTrusted);
        }, { once: true });
      });
      await confirm.click();
      await expect(page.locator('body')).toHaveAttribute('data-confirm-activation', 'true');
      expect(await readFixtureSubmissions(page)).toEqual([warning]);
      await expect(dialog).toHaveCount(0);
    });

    test('WARN: dirty composer Enter opens and retains the warning', async ({ page }) => {
      const { composer, dialog } = controls(page);
      await composer.fill(warning);
      await composer.press('Enter');
      await expect(dialog).toHaveAccessibleName(warnTitle);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
    });

    test('WARN: cancel button, Escape, and trusted keyboard confirmation', async ({ page }) => {
      const { composer, confirm, dialog, send } = controls(page);
      await composer.fill(warning);
      await send.click();
      await expect(dialog).toHaveAccessibleName(warnTitle);
      await dialog.getByRole('button', { name: 'Отмена' }).click();
      await expect(dialog).toHaveCount(0);
      await send.click();
      await expect(dialog.getByRole('button', { name: 'Отмена' })).toBeFocused();
      await page.keyboard.press('Escape');
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      await expect(dialog).toHaveCount(0);
      await send.click();
      await confirm.evaluate((button) => {
        button.addEventListener('click', (event) => {
          document.body.dataset.confirmActivation = String(event.isTrusted);
        }, { once: true });
      });
      await page.keyboard.press('Tab');
      await expect(confirm).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('body')).toHaveAttribute('data-confirm-activation', 'true');
      expect(await readFixtureSubmissions(page)).toEqual([warning]);
    });

    test('WARN: edit event revokes the dialog and the updated draft needs a new attempt', async ({ page }) => {
      const { composer, send, dialog } = controls(page);
      await composer.fill(warning);
      await send.click();
      await expect(dialog).toBeVisible();
      await composer.evaluate((element) => {
        if (element instanceof HTMLTextAreaElement) element.value = 'Updated safe fixture';
        else element.textContent = 'Updated safe fixture';
        element.dispatchEvent(new InputEvent('input', { bubbles: true }));
      });
      await expect(dialog).toHaveCount(0);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      await send.click();
      expect(await readFixtureSubmissions(page)).toEqual(['Updated safe fixture']);
    });

    test('WARN: policy revision revokes the dialog and the stricter rule applies', async ({ page }) => {
      const { composer, send, dialog } = controls(page);
      await composer.fill(warning);
      await send.click();
      await expect(dialog).toHaveAccessibleName(warnTitle);
      await page.evaluate((policy) => window.lovconfTestGate.setPolicy(policy), {
        ...DEFAULT_POLICY, revision: 'fixture-stricter-v1',
        rules: { ...DEFAULT_POLICY.rules, INTERNAL_HOST: 'BLOCK' },
      });
      await expect(dialog).toHaveCount(0);
      await send.click();
      await expect(dialog).toHaveAccessibleName(blockTitle);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
    });

    test('MASK: preview changes only the composer and a new submit dispatches the replacement', async ({ page }) => {
      const { composer, send, dialog, mask } = controls(page);
      await composer.fill(maskable);
      await send.click();
      await expect(dialog).toHaveAccessibleName(maskTitle);
      await mask.click();
      await expect(dialog).toHaveCount(0);
      const current = await composer.evaluate((element) => element instanceof HTMLTextAreaElement
        ? element.value : element.textContent);
      expect(current).toBe(masked);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      await composer.press('Enter');
      expect(await readFixtureSubmissions(page)).toEqual([masked]);
    });

    test('MASK: residual WARN needs a new attempt and explicit confirmation', async ({ page }) => {
      const { composer, send, dialog, mask, confirm } = controls(page);
      await composer.fill(`${maskable} for ${warning}`);
      await send.click();
      await mask.click();
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      await expect(dialog).toHaveCount(0);
      await send.click();
      await expect(dialog).toHaveAccessibleName(warnTitle);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      await confirm.click();
      expect(await readFixtureSubmissions(page)).toEqual([`${masked} for ${warning}`]);
    });

    test('MASK: a preview exceeding the scan limit is refused before replacement', async ({ page }) => {
      const { composer, send, dialog, mask } = controls(page);
      const draft = 'a@b.co ' + 'x '.repeat(16_381).slice(0, 32_761);
      await composer.fill(draft);
      await send.click();
      await mask.click();
      await expect(dialog).toHaveText(/Автоматическая замена не прошла проверку/);
      const unchanged = await composer.evaluate((element, expected) => {
        const value = element instanceof HTMLTextAreaElement ? element.value : element.textContent;
        return value === expected;
      }, draft);
      expect(unchanged).toBe(true);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
    });

    test('rapid double click on an unchanged draft dispatches only once', async ({ page }) => {
      const { composer, send } = controls(page);
      await composer.fill('Safe fixture held in place after click');
      await send.dblclick();
      expect((await readFixtureSubmissions(page)).length).toBe(1);
    });

    test('two rapid Enter presses on an unchanged draft dispatch only once', async ({ page }) => {
      const { composer } = controls(page);
      await composer.fill('Safe fixture held in place after Enter');
      await composer.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      expect((await readFixtureSubmissions(page)).length).toBe(1);
    });

    test('route hash change invalidates a pending approval', async ({ page }) => {
      const { composer, send, dialog } = controls(page);
      await composer.fill(warning);
      await send.click();
      await page.evaluate(() => { location.hash = 'another-fixture-chat'; });
      await expect(dialog).toHaveCount(0);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      await send.click();
      await expect(dialog).toHaveAccessibleName(warnTitle);
    });

    test('same-document SPA route change revokes a pending approval', async ({ page }) => {
      const { composer, send, dialog } = controls(page);
      await composer.fill(warning);
      await send.click();
      await expect(dialog).toHaveAccessibleName(warnTitle);
      await page.evaluate(() => { history.pushState(null, '', '/alternate-chat'); });
      await expect(dialog).toHaveCount(0);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      await send.click();
      await expect(dialog).toHaveAccessibleName(warnTitle);
    });

    test('WARN: text swapped during trusted confirmation does not dispatch', async ({ page }) => {
      const { composer, send, confirm, dialog } = controls(page);
      await composer.fill(warning);
      await send.click();
      await expect(dialog).toHaveAccessibleName(warnTitle);
      await confirm.evaluate((button) => {
        button.addEventListener('click', () => {
          const field = document.querySelector<HTMLElement>('textarea, [contenteditable]');
          if (field instanceof HTMLTextAreaElement) field.value = 'Changed inside confirmation';
          else if (field) field.textContent = 'Changed inside confirmation';
        }, { capture: true, once: true });
      });
      await confirm.click();
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
    });

    test('replacing the composer revokes a pending approval', async ({ page }) => {
      const { composer, send, dialog } = controls(page);
      await composer.fill(warning);
      await send.click();
      await composer.evaluate((element) => { element.replaceWith(element.cloneNode(true)); });
      await expect(dialog).toHaveCount(0);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
    });

    test('ambiguous DOM is degraded and cancels recognized form attempts', async ({ page }) => {
      const { composer, send } = controls(page);
      await composer.fill('Safe fixture');
      await composer.evaluate((element) => {
        const duplicate = element.cloneNode(true) as HTMLElement;
        duplicate.setAttribute('aria-label', 'Duplicate');
        element.after(duplicate);
      });
      await expect(page.getByRole('status')).toHaveText(degradedLabel);
      await send.click();
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
    });

    test('invalid policy is degraded and cancels recognized submissions', async ({ page }) => {
      const { composer, send, dialog } = controls(page);
      await page.evaluate(() => window.lovconfTestGate.setPolicy({ revision: 'invalid' }));
      await expect(page.getByRole('status')).toHaveText(degradedLabel);
      await composer.fill('Safe fixture with unavailable policy');
      await send.click();
      await expect(dialog).toHaveText(/Правила проверки недоступны/);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
    });

    test('MASK: replacement readback mismatch never triggers dispatch', async ({ page }) => {
      const { composer, send, dialog, mask } = controls(page);
      await composer.fill(maskable);
      await composer.evaluate((element) => {
        element.addEventListener('input', () => {
          if (element instanceof HTMLTextAreaElement) element.value = 'Modified by fixture';
          else element.textContent = 'Modified by fixture';
        }, { once: true });
      });
      await send.click();
      await mask.click();
      await expect(dialog).toHaveText(/Не удалось применить замену/);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
    });

    test('commit failure is reported and no dispatch reaches the sink', async ({ page }) => {
      const { composer, send, dialog } = controls(page);
      await composer.fill('Safe fixture with failed activation');
      await send.evaluate((button, provider) => {
        if (provider === 'chatgpt') {
          button.addEventListener('click', (event) => event.preventDefault());
        } else {
          HTMLFormElement.prototype.requestSubmit = () => { throw new Error('Fixture commit failure'); };
        }
      }, provider);
      await send.click();
      await expect(dialog).toHaveText(/Не удалось выполнить проверенную отправку/);
      expect(await readFixtureSubmissions(page)).toHaveLength(0);
      expect(await page.evaluate(() => window.lovconfTestGate.events())).toEqual([
        { provider, outcome: 'DISPATCH_FAILED', categories: [] },
      ]);
    });
  });
}
