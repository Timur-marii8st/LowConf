import { passages } from '../../apps/extension/src/newmean/ensemble/passages';
import { expect, test } from 'vitest';
import { additional } from './data/additional';
import { ordinary } from './data/ordinary';
import { routine } from './data/context';
import { trainEN, devEN } from './data/en';
import { trainRU, devRU } from './data/ru';
import { detectBusiness } from '../../apps/extension/src/newmean/business';
import { classify, screenBusiness } from '../../apps/extension/src/newmean/ensemble';

test('development messages stay separate from training and retain baseline findings', () => {
  const training = new Set([...trainRU, ...trainEN, ...additional, ...routine].flat());
  for (const [language, pairs] of [['ru', devRU], ['en', devEN]] as const) {
    const totals = { language, total: pairs.length, tp: 0, fp: 0, ruleTP: 0, ruleFP: 0, modelTP: 0, modelFP: 0 };
    for (const pair of pairs) {
      for (const [i, text] of pair.entries()) {
        expect(training.has(text)).toBe(false);
        const rules = detectBusiness(text);
        const result = screenBusiness(text, 'automatic');
        const manual = screenBusiness(text, 'manual');
        expect(Boolean(manual.length)).toBe(Boolean(result.length));
        expect(rules.length > 0 && result.length === 0).toBe(false);
        const model = Array.from(passages(text)).some(({ start, end }) => classify(text.slice(start, end)));
        if (rules.length) totals[i ? 'ruleFP' : 'ruleTP']++;
        if (model) totals[i ? 'modelFP' : 'modelTP']++;
        if (result.length) totals[i ? 'fp' : 'tp']++;
      }
    }
    if (process.env.LOVCONF_SHOW_COUNTS === '1') process.stdout.write(JSON.stringify(totals) + '\n');
    expect(totals.tp).toBeGreaterThanOrEqual(totals.ruleTP);
    expect(totals.fp).toBeLessThanOrEqual(totals.ruleFP + 2);
  }
});

test('reproduces the packaged coefficients and threshold without reading any holdout', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const trainer = fileURLToPath(new URL('./train.ts', import.meta.url));
  expect(() => execFileSync(process.execPath, [trainer, '--check'], { stdio: 'ignore' })).not.toThrow();
}, 30000);

test('calibration messages remain isolated and limit extra routine warnings', () => {
  let warnings = 0;
  let previous = 0;
  for (const text of ordinary) {
    if (detectBusiness(text).length) previous++;
    if (screenBusiness(text, 'automatic').length) warnings++;
  }
  if (process.env.LOVCONF_SHOW_COUNTS === '1') process.stdout.write(JSON.stringify({
    ordinary: ordinary.length, previous, warnings,
  }) + '\n');
  expect(warnings).toBeLessThanOrEqual(previous + 1);
});
