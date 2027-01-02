import { createHash } from 'node:crypto';
import { auditRU } from './semantic-audit';
import { readFile } from 'node:fs/promises';
import { expect, test, vi } from 'vitest';
import { trainRU, devRU } from '../../tools/business/data/ru';
import { routine } from '../../tools/business/data/context';
import { ordinary } from '../../tools/business/data/ordinary';
import { additional } from '../../tools/business/data/additional';
import { contrasts } from '../../tools/rubert/contrasts';
import { detectBusiness } from '../../apps/extension/src/newmean/business';
import { isBoundary } from '../../apps/extension/src/newmean/engine/assets';
import { inferSemantic } from '../../apps/extension/src/newmean/semantic/infer';
import { screenBusiness, screenWithSemantics } from '../../apps/extension/src/newmean/ensemble';
import { commercial } from './commercial';
import { enterprise } from './enterprise';
import { reviewSplit } from './review-split';
import { semanticRU } from './semantic-ru';

const normalize = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const used = new Set([...trainRU, ...devRU, ...routine, ...ordinary, ...additional, ...contrasts].flat().map(normalize));

async function evaluate(rows: readonly { text: string; sensitive: boolean }[], dev = false) {
  const count = { positives: 0, negatives: 0, beforeTP: 0, beforeFP: 0, tp: 0, fp: 0,
    lost: 0, addedFP: 0, routed: 0, windows: 0, errors: 0 };
  for (const { text, sensitive } of rows) {
    count[sensitive ? 'positives' : 'negatives']++;
    try {
      if (!dev && used.has(normalize(text))) throw new Error();
      const before = !!screenBusiness(text, 'automatic').length;
      let calls = 0;
      const after = await screenWithSemantics(text, 'automatic', ids => {
        calls++;
        return inferSemantic(ids);
      });
      const manual = await screenWithSemantics(text, 'manual', inferSemantic);
      if (manual.length > 256 || !!manual.length !== !!after.length ||
          detectBusiness(text).some(rule => !manual.some(hit => hit.start <= rule.start && hit.end >= rule.end)) ||
          manual.some(({ start, end }) => start >= end || !isBoundary(text, start) || !isBoundary(text, end))) throw new Error();
      if (calls) count.routed++;
      count.windows += calls;
      if (before) count[sensitive ? 'beforeTP' : 'beforeFP']++;
      if (after.length) count[sensitive ? 'tp' : 'fp']++;
      if (sensitive && before && !after.length) count.lost++;
      if (!sensitive && !before && after.length) count.addedFP++;
    } catch {
      count.errors++;
    }
  }
  return count;
}

test('compare commercial interventions before and after the CPU semantic pass', async () => {
  const origin = 'chrome-extension://' + 'a'.repeat(32);
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', async (url: string) => {
    if (url !== origin + '/rubert/encoder.bin') throw new Error();
    return new Response(await readFile(new URL('../../apps/extension/ner-assets/rubert/encoder.bin', import.meta.url)));
  });
  try {
    const earlier = new Set([...enterprise, ...commercial, ...reviewSplit].map(row => normalize(row.text)));
    expect(semanticRU.some(row => earlier.has(normalize(row.text)))).toBe(false);
    const digest = createHash('sha256').update(JSON.stringify(auditRU)).digest('hex');
    expect(digest).toBe('64349120396ecf43e325f9bacb2b06c5916cc796daed52b95e9745dbb8f2f904');
    for (const row of semanticRU) earlier.add(normalize(row.text));
    expect(auditRU.some(row => earlier.has(normalize(row.text)))).toBe(false);
    const report = {
      U05: await evaluate(auditRU),
      dev: await evaluate([
        ...devRU.flatMap(([p, n]) => [{ text: p, sensitive: true }, { text: n, sensitive: false }]),
        ...ordinary.filter(t => /[а-яё]/iu.test(t)).map(text => ({ text, sensitive: false })),
      ], true),
      U03: await evaluate(semanticRU),
      T03ru: await evaluate(enterprise.filter(row => row.lang === 'ru')),
      T07ru: await evaluate(reviewSplit.filter(row => row.lang === 'ru')),
      R05: await evaluate(commercial),
      T03en: await evaluate(enterprise.filter(row => row.lang === 'en')),
      T07en: await evaluate(reviewSplit.filter(row => row.lang === 'en')),
    };
    if (process.env.LOVCONF_SHOW_COUNTS === '1') process.stdout.write(JSON.stringify(report) + '\n');
    for (const series of Object.values(report)) expect(series.errors).toBe(0);
    // Keep the blind audit separate from historical regressions. In T03
    // the new model introduces two false alarms and loses one earlier hit.
    for (const [series, minTP, maxFP, maxLost] of [
      [report.U05, 31, 2, 0], [report.U03, 24, 1, 0], [report.dev, 18, 0, 0],
      [report.T03ru, 24, 4, 1], [report.T07ru, 17, 1, 0], [report.R05, 23, 1, 0],
    ] as const) {
      expect(series.tp).toBeGreaterThanOrEqual(minTP);
      expect(series.fp).toBeLessThanOrEqual(maxFP);
      expect(series.lost).toBeLessThanOrEqual(maxLost);
    }
    expect(report.T03en.windows + report.T07en.windows).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
}, 30_000);
