import { detectBusiness } from '../../apps/extension/src/newmean/business';
import { isBoundary } from '../../apps/extension/src/newmean/engine/assets';
import { createHash } from 'node:crypto';
import { normalize, validateData } from '../../tools/stack/validate';
import { stackRU } from './stack-ru';
import { commercial } from './commercial';
import { holdout } from './holdout';
import { readFile } from 'node:fs/promises';
import { expect, test, vi } from 'vitest';
import { semanticRU } from './semantic-ru';
import { auditRU } from './semantic-audit';
import { enterprise } from './enterprise';
import { reviewSplit } from './review-split';
import { inferSemantic } from '../../apps/extension/src/newmean/semantic/infer';
import { screenWithSemantics, type Variant } from '../../apps/extension/src/newmean/ensemble';

type Example = { text: string; sensitive: boolean };
const historical = [...semanticRU, ...auditRU, ...enterprise.filter(row => row.lang === 'ru'),
  ...reviewSplit.filter(row => row.lang === 'ru')];

async function measure(rows: readonly Example[], variant: Variant) {
  const count = { tp: 0, fp: 0, routed: 0, calls: 0, unroutedMiss: 0, keepMiss: 0, lowerMiss: 0, ruleFP: 0, fixedFP: 0 };
  for (const { text, sensitive } of rows) {
    let calls = 0;
    let kept = false;
    const hits = await screenWithSemantics(text, 'automatic', async ids => {
      calls++;
      const decision = await inferSemantic(ids);
      if (decision === 'keep') kept = true;
      return decision;
    }, variant);
    if (hits.length && !sensitive) {
      if (!calls) count.fixedFP++;
      if (detectBusiness(text).length) count.ruleFP++;
    }
    if (variant === 'stack') {
      const manual = await screenWithSemantics(text, 'manual', inferSemantic);
      expect(!!manual.length).toBe(!!hits.length);
      expect(manual.every(r => r.start < r.end && isBoundary(text, r.start) && isBoundary(text, r.end))).toBe(true);
    }
    if (calls) count.routed++;
    count.calls += calls;
    if (hits.length) count[sensitive ? 'tp' : 'fp']++;
    else if (sensitive) count[!calls ? 'unroutedMiss' : kept ? 'keepMiss' : 'lowerMiss']++;
  }
  return count;
}

test('diagnose Russian business misses without collecting fragments', async () => {
  const origin = 'chrome-extension://' + 'a'.repeat(32);
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', async (url: string) => {
    if (url !== origin + '/rubert/encoder.bin') throw new Error();
    return new Response(await readFile(new URL('../../apps/extension/ner-assets/rubert/encoder.bin', import.meta.url)));
  });
  try {
    const digest = createHash('sha256').update(JSON.stringify(stackRU)).digest('hex');
    expect(digest).toBe('f0cba4b79b1e16bcd13ce3a2fd1e7dad3267f46df61b7d38e8617379bd33b131');
    expect(stackRU.filter(row => row.sensitive)).toHaveLength(80);
    expect(stackRU.filter(row => !row.sensitive)).toHaveLength(80);
    const training = validateData();
    const previous = [...historical, ...commercial, ...holdout];
    expect(previous.some(x => training.has(normalize(x.text)))).toBe(false);
    for (const row of previous) training.add(normalize(row.text));
    expect(stackRU.some(x => training.has(normalize(x.text)))).toBe(false);
    expect(new Set(stackRU.map(x => normalize(x.text))).size).toBe(stackRU.length);
    const baseline = await measure(historical, 'legacy');
    const prep = await measure(historical, 'preprocess');
    const stacked = await measure(historical, 'stack');
    if (process.env.LOVCONF_SHOW_COUNTS === '1') process.stdout.write(JSON.stringify({ baseline, prep, stacked }) + '\n');
    expect(baseline.tp).toBe(96);
    expect(baseline.fp).toBe(8);
    expect(stacked.tp).toBeGreaterThan(baseline.tp);
    expect(stacked.fp).toBeLessThanOrEqual(baseline.fp);
    const blind = {
      before: await measure(stackRU, 'legacy'),
      prep: await measure(stackRU, 'preprocess'),
      stack: await measure(stackRU, 'stack'),
    };
    expect(blind.stack.tp).toBeGreaterThanOrEqual(67);
    expect(blind.stack.fp).toBeLessThanOrEqual(12);
    if (process.env.LOVCONF_SHOW_COUNTS === '1') process.stdout.write(JSON.stringify({ blind }) + '\n');
  } finally {
    vi.unstubAllGlobals();
  }
}, 60_000);
