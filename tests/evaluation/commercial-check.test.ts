import { expect, test } from 'vitest';
import { detectBusiness } from '../../apps/extension/src/newmean/business';
import { commercial } from './commercial';

test('R05 scores only business detection, with message-level counts and no raw failure output', () => {
  const counts = { tp: 0, fp: 0, tn: 0, fn: 0, errors: 0 };
  for (const { text, sensitive } of commercial) {
    try {
      const spans = detectBusiness(text);
      if (spans.length > 256 || spans.some(({ start, end }) =>
        start < 0 || end > text.length || start >= end)) throw new Error();
      if (sensitive) counts[spans.length ? 'tp' : 'fn']++;
      else counts[spans.length ? 'fp' : 'tn']++;
    } catch {
      counts.errors++;
    }
  }
  if (process.env.LOVCONF_SHOW_COUNTS === '1') process.stdout.write(JSON.stringify(counts) + '\n');
  // R05 v1 baseline, independent of any other warning source.
  expect(counts.tp).toBeGreaterThanOrEqual(12);
  expect(counts.fp).toBeLessThanOrEqual(1);
  expect(counts.errors).toBe(0);
  expect(counts.tp + counts.fn).toBe(24);
  expect(counts.tn + counts.fp).toBe(24);
});
