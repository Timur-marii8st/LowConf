import { passages } from '../../apps/extension/src/newmean/ensemble/passages';
// Synthetic, local CPU timing for the commercial branch only.
import { test, expect } from 'vitest';
import { performance } from 'node:perf_hooks';
import { describe } from '../../apps/extension/src/newmean/ensemble/features';
import { screenBusiness } from '../../apps/extension/src/newmean/ensemble/index';
import { detectBusiness } from '../../apps/extension/src/newmean/business/index';

test('keeps routine long text out of the commercial classifier', () => {
  const body = Array.from({ length: 2400 }, (_, i) => 'Раздел ' + i + '. Оформите заголовок и проверьте орфографию.').join(' ');
  for (const length of [512, 4096, 32768]) {
    const text = body.slice(0, length);
    const fragments = Array.from(passages(text));
    const candidates = fragments.filter(({ start, end }) => describe(text.slice(start, end), true).candidate).length;
    expect(candidates).toBe(0);
    expect(screenBusiness(text, 'automatic')).toHaveLength(0);
    if (process.env.LOVCONF_TIMING !== '1') continue;
    const before: number[] = [];
    const after: number[] = [];
    for (let i = 0; i < 21; i++) {
      const a = performance.now();
      detectBusiness(text);
      const b = performance.now();
      screenBusiness(text, 'automatic');
      const c = performance.now();
      if (i) {
        before.push(b - a);
        after.push(c - b);
      }
    }
    const median = (s: number[]) => {
      s.sort((a, b) => a - b);
      return Math.round((s[9]! + s[10]!) * 50) / 100;
    };
    process.stdout.write(JSON.stringify({ length, passages: fragments.length, candidates, rulesMs: median(before), ensembleMs: median(after) }) + '\n');
  }
}, 30000);
