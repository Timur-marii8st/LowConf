import { stackRU } from '../../../../../tests/evaluation/stack-ru';
import { readFile } from 'node:fs/promises';
import { expect, test, vi } from 'vitest';
import { evaluate } from '@lovconf/pipeline';
import { DEFAULT_POLICY } from '@lovconf/policy';
import { auditRU } from '../../../../../tests/evaluation/semantic-audit';
import { semanticRU } from '../../../../../tests/evaluation/semantic-ru';
import { inferSemantic } from '../semantic/infer';
import { screen } from './client';
import { infer } from './infer';

// Reproduce the pre-stack router and compare with the production path.
// Both use the same local NewMean and RuBERT weights.
let enabled = false;
vi.mock('../ensemble', async importOriginal => {
  const api = await importOriginal<typeof import('../ensemble')>();
  return {
    ...api,
    screenWithSemantics: (text: string, mode: 'automatic' | 'manual', predict: (ids: number[]) => Promise<unknown>) =>
      api.screenWithSemantics(text, mode, predict, enabled ? 'stack' : 'legacy'),
  };
});
vi.mock('wxt/browser', () => ({
  browser: { runtime: {
    sendMessage(request: { type: string; revision: string; ids: unknown }) {
      if (request.revision !== DEFAULT_POLICY.revision) throw new Error();
      if (request.type === 'SEMANTIC_WINDOW') return inferSemantic(request.ids);
      if (request.type === 'NER_WINDOW') return infer(request.ids);
      throw new Error();
    },
  } },
}));

test('distinguish any intervention from commercial warnings on Russian sets', async () => {
  const origin = 'chrome-extension://' + 'a'.repeat(32);
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', async (url: string) => {
    if (url !== origin + '/rubert/encoder.bin' && url !== origin + '/newmean/model_q4e.onnx') throw new Error();
    return new Response(await readFile(new URL('../../../ner-assets/' + url.slice(origin.length + 1), import.meta.url)));
  });
  try {
    for (const [set, rows] of [['U05', auditRU], ['U03', semanticRU], ['V03', stackRU]] as const) {
      for (enabled of [false, true]) {
        const stats = { set, enabled, sensitive: 0, ordinary: 0, errors: 0 };
        for (const { text, sensitive } of rows) {
          const { decision } = evaluate(text, DEFAULT_POLICY);
          if (decision.reason === 'CHECK_FAILED') stats.errors++;
          else if (decision.action !== 'ALLOW') stats[sensitive ? 'sensitive' : 'ordinary']++;
          else {
            const result = await screen(text, new AbortController().signal, DEFAULT_POLICY.revision);
            if (result === 'error') stats.errors++;
            else if (result !== 'clean') stats[sensitive ? 'sensitive' : 'ordinary']++;
          }
        }
        if (process.env.LOVCONF_SHOW_COUNTS === '1') process.stdout.write(JSON.stringify(stats) + '\n');
        expect(stats.errors).toBe(0);
        if (enabled && set !== 'V03') {
          expect(stats.sensitive).toBeGreaterThanOrEqual(set === 'U05' ? 31 : 26);
          expect(stats.ordinary).toBeLessThanOrEqual(set === 'U05' ? 3 : 1);
        }
      }
    }
  } finally {
    vi.unstubAllGlobals();
  }
}, 120_000);
