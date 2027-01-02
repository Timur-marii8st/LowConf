import { createHash } from 'node:crypto';
import { reviewSplit } from './review-split';
import { expect, test } from 'vitest';
import { additional } from '../../tools/business/data/additional';
import { ordinary } from '../../tools/business/data/ordinary';
import { routine } from '../../tools/business/data/context';
import { trainRU, devRU } from '../../tools/business/data/ru';
import { trainEN, devEN } from '../../tools/business/data/en';
import { detectBusiness } from '../../apps/extension/src/newmean/business';
import { passages } from '../../apps/extension/src/newmean/ensemble/passages';
import { describe } from '../../apps/extension/src/newmean/ensemble/features';
import { screenBusiness } from '../../apps/extension/src/newmean/ensemble';
import { commercial } from './commercial';
import { enterprise } from './enterprise';

const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const used = new Set([...trainRU, ...devRU, ...trainEN, ...devEN, ...routine, ...ordinary, ...additional].flat().map(normalize));

function evaluate(rows: readonly { text: string; sensitive: boolean }[]) {
  const count = { positives: 0, negatives: 0, baselineTP: 0, baselineFP: 0, tp: 0, fp: 0, routed: 0, errors: 0 };
  for (const { text, sensitive } of rows) {
    count[sensitive ? 'positives' : 'negatives']++;
    try {
      if (used.has(normalize(text))) throw new Error();
      const before = detectBusiness(text).length > 0;
      if (!before && Array.from(passages(text)).some(({ start, end }) =>
        end - start >= 8 && describe(text.slice(start, end), true).candidate)) count.routed++;
      const after = screenBusiness(text, 'automatic');
      const manual = screenBusiness(text, 'manual');
      if (manual.length > 256 || !!manual.length !== !!after.length || (before && !after.length) ||
          manual.some(({ start, end }) => start < 0 || start >= end || end > text.length)) throw new Error();
      if (before) count[sensitive ? 'baselineTP' : 'baselineFP']++;
      if (after.length) count[sensitive ? 'tp' : 'fp']++;
    } catch {
      count.errors++;
    }
  }
  return count;
}

test('score frozen commercial tests independently of unrelated PII or policy decisions', () => {
  const digest = createHash('sha256').update(JSON.stringify(reviewSplit)).digest('hex');
  expect(digest).toBe('89052e51df03afd7ee8be68179e29121137a6f00fbe65585f2044c2c9a20c45a');
  const earlier = new Set([...commercial, ...enterprise].map(row => normalize(row.text)));
  expect(reviewSplit.some(row => earlier.has(normalize(row.text)))).toBe(false);
  const report = {
    R05: evaluate(commercial),
    T07ru: evaluate(reviewSplit.filter(row => row.lang === 'ru')),
    T07en: evaluate(reviewSplit.filter(row => row.lang === 'en')),
    T03ru: evaluate(enterprise.filter(row => row.lang === 'ru')),
    T03en: evaluate(enterprise.filter(row => row.lang === 'en')),
  };
  if (process.env.LOVCONF_SHOW_COUNTS === '1') process.stdout.write(JSON.stringify(report) + '\n');
  for (const series of Object.values(report)) {
    expect(series.errors).toBe(0);
    expect(series.positives).toBeGreaterThanOrEqual(20);
    expect(series.negatives).toBe(series.positives);
    expect(series.tp).toBeGreaterThanOrEqual(series.baselineTP);
  }
  // Reference counts on the frozen model. Compare by corpus so improvement
  // on the familiar R05 split cannot hide a regression on new messages.
  expect(report.R05.tp).toBeGreaterThanOrEqual(23);
  expect(report.R05.fp).toBeLessThanOrEqual(1);
  expect(report.T03ru.tp + report.T03en.tp).toBeGreaterThanOrEqual(39);
  expect(report.T03ru.fp + report.T03en.fp).toBeLessThanOrEqual(6);
  expect(report.T07ru.tp + report.T07en.tp).toBeGreaterThanOrEqual(29);
  expect(report.T07ru.fp + report.T07en.fp).toBeLessThanOrEqual(2);
});
