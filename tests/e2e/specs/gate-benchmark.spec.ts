import { expect, test } from '@playwright/test';
import { isolateFixtureContext } from '../fixture-harness';
import { openFixtureGate, providers, readyLabel } from './gate-fixture';

for (const provider of providers) {
  test(`benchmark fixture gate / ${provider}: click to MASK dialog`, async ({ page, context }) => {
    await isolateFixtureContext(context);
    await openFixtureGate(page, provider);
    await expect(page.getByRole('status')).toHaveText(readyLabel);
    const results = await page.evaluate(async () => {
      const composer = document.querySelector<HTMLElement>('textarea, [contenteditable]');
      const send = document.querySelector<HTMLButtonElement>('button[type="submit"]');
      const shadow = document.querySelector('lovconf-gate')?.shadowRoot;
      if (!composer || !send || !shadow) throw new Error('Fixture benchmark controls unavailable');

      const measure = async (length: number, iteration: number) => {
        await Promise.resolve();
        const prefix = `Synthetic measurement ${iteration} benchmark@example.invalid `;
        const text = prefix + 't. '.repeat(Math.ceil((length - prefix.length) / 3)).slice(0, length - prefix.length);
        if (composer instanceof HTMLTextAreaElement) composer.value = text;
        else composer.textContent = text;
        composer.dispatchEvent(new InputEvent('input', { bubbles: true }));
        const start = performance.now();
        send.click();
        const dialog = shadow.querySelector('dialog[open]');
        const cancel = dialog?.querySelector<HTMLButtonElement>('button');
        const duration = performance.now() - start;
        if (!dialog || !cancel) throw new Error('Missing fixture benchmark dialog');
        cancel.click();
        return duration;
      };

      const coldMs = await measure(512, -1);
      const warmup = 20;
      const sampleCount = 100;
      const measurements = [];
      for (const length of [512, 4_096, 16_384, 32_768]) {
        for (let index = 0; index < warmup; index++) await measure(length, index);
        const durations = [];
        for (let index = 0; index < sampleCount; index++) durations.push(await measure(length, warmup + index));
        durations.sort((left, right) => left - right);
        measurements.push({ length, p50: durations[Math.ceil(sampleCount * 0.5) - 1],
          p95: durations[Math.ceil(sampleCount * 0.95) - 1] });
      }
      return { coldMs, warmup, sampleCount, measurements, submissions: window.lovconfFixture.submissions().length };
    });
    expect(results.submissions).toBe(0);
    console.log(JSON.stringify({ provider, ...results }));
  });
}
