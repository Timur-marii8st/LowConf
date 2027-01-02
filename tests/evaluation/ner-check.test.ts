import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { scanLocal } from '../../apps/extension/src/newmean/engine/scan';
import { shouldWarn } from '../../apps/extension/src/newmean/precision';
import { evaluate } from '../../packages/pipeline/src/index';
import { DEFAULT_POLICY } from '../../packages/policy/src/index';
import { loadCorpus } from './corpus';

// Message-level intervention counts, separate from the exact-span A12 metrics.
// This frozen corpus only annotates the eight rule categories.
it('retains detected positive requests and reduces unlabelled alerts on synthetic test v1', async () => {
  const origin = 'chrome-extension://' + 'a'.repeat(32);
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', async (url: string) => {
    const name = url.slice(origin.length + 1);
    if (!['rubert/encoder.bin', 'newmean/model_q4e.onnx', 'newmean/tokenizer.web.json'].includes(name)) throw new Error();
    return new Response(await readFile(new URL('../../apps/extension/ner-assets/' + name, import.meta.url)));
  });
  const unlabelled = { before: 0, after: 0, rules: 0, total: 0 };
  const positive = { ...unlabelled };
  try {
    for (const { text, labels, split } of loadCorpus().records) {
      if (split !== 'test') continue;
      const result = await scanLocal(text);
      if (!result.ok) throw new Error('Inference failed');
      const count = labels.length ? positive : unlabelled;
      const decision = evaluate(text, DEFAULT_POLICY).decision;
      if (decision.reason === 'CHECK_FAILED') throw new Error('Rule evaluation failed');
      const rule = decision.action !== 'ALLOW';
      count.total++;
      if (rule) count.rules++;
      if (rule || result.hits.some(hit => hit.source === 'model')) count.before++;
      if (rule || shouldWarn(text, result.hits)) count.after++;
    }
    expect(unlabelled).toEqual({ before: 8, after: 6, rules: 0, total: 12 });
    expect(positive).toEqual({ before: 15, after: 15, rules: 11, total: 16 });
  } finally {
    vi.unstubAllGlobals();
  }
}, 30_000);
