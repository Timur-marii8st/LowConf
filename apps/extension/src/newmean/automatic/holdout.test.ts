import { inferSemantic } from '../semantic/infer';
import { readFile } from 'node:fs/promises';
import { expect, test, vi } from 'vitest';
import { screen } from './client';
import { infer } from './infer';
import { evaluate } from '@lovconf/pipeline';
import { DEFAULT_POLICY } from '@lovconf/policy';
import { holdout } from '../../../../../tests/evaluation/holdout';

// Use the packaged CPU model and real tokenizer. Replace only browser transport.
// Do not use a spy here: it would retain all token windows until test teardown.
vi.mock('wxt/browser', () => ({
  browser: { runtime: {
    sendMessage(request: { type: string; revision: string; ids: unknown }) {
      if (request.type === 'SEMANTIC_WINDOW' && request.revision === DEFAULT_POLICY.revision) return inferSemantic(request.ids);
      if (request.type !== 'NER_WINDOW' || request.revision !== DEFAULT_POLICY.revision) throw new Error();
      return infer(request.ids);
    },
  } },
}));

function counts() {
  return { total: 0, rules: 0, combined: 0, errors: 0 };
}

test('Q01 measures intervention on frozen bilingual prompts under the default policy', async () => {
  const origin = 'chrome-extension://' + 'a'.repeat(32);
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === origin + '/rubert/encoder.bin') return new Response(await readFile(new URL('../../../ner-assets/rubert/encoder.bin', import.meta.url)));
    if (url !== origin + '/newmean/model_q4e.onnx') throw new Error();
    const model = new URL('../../../ner-assets/newmean/model_q4e.onnx', import.meta.url);
    return new Response(await readFile(model));
  });
  const sensitive = counts();
  const ordinary = counts();
  const groups = new Map<string, ReturnType<typeof counts>>();
  try {
    for (const row of holdout) {
      const group = groups.get(row.group) ?? counts();
      groups.set(row.group, group);
      const counters = [group, row.sensitive ? sensitive : ordinary];
      for (const counter of counters) counter.total++;
      try {
        const { decision } = evaluate(row.text, DEFAULT_POLICY);
        if (decision.reason === 'CHECK_FAILED') throw new Error();
        const rule = decision.action !== 'ALLOW';
        const model = decision.action === 'BLOCK' || decision.action === 'MASK'
          ? 'skipped' : await screen(row.text, new AbortController().signal, DEFAULT_POLICY.revision);
        if (model === 'error') throw new Error();
        for (const counter of counters) {
          if (rule) counter.rules++;
          if (rule || model === 'warn' || model === 'business') counter.combined++;
        }
      } catch {
        for (const counter of counters) counter.errors++;
      }
    }
    if (process.env.LOVCONF_SHOW_COUNTS === '1') {
      process.stdout.write(JSON.stringify({ sensitive, ordinary, groups: Object.fromEntries(groups) }) + '\n');
    }
    expect(sensitive.errors + ordinary.errors).toBe(0);
    expect(sensitive.total).toBe(40);
    expect(ordinary.total).toBe(40);
    // Floors recorded on ed45581 before integration of the Q02 filter.
    expect(sensitive.combined).toBeGreaterThanOrEqual(35);
    expect(ordinary.combined).toBeLessThanOrEqual(7);
  } finally {
    vi.unstubAllGlobals();
  }
}, 60_000);
