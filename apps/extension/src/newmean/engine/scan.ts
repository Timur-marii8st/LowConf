import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import { scan } from '@lovconf/detection';
import type { Hit, ScanReply } from '../protocol';
import { bestTags, decodeSpans, makeWindows } from '../vendor/decode.js';
import { createBuiltinEngine } from '../vendor/engines/builtin.js';
import { Tokenizer } from '../vendor/tokenizer.js';
import { isBoundary, labels, loadAsset, MAX_HITS, tags } from './assets';
import { uniqueWindows } from './windows';

async function predict(text: string) {
  const [weights, vocabulary] = await Promise.all([
    loadAsset('model_q4e.onnx'), loadAsset('tokenizer.web.json'),
  ]);
  const tokenizer = new Tokenizer(JSON.parse(new TextDecoder().decode(vocabulary)));
  const encoding = tokenizer.encode(text);
  const windows = makeWindows(encoding.ids, tokenizer.bosId, tokenizer.eosId, 256, 64);
  const engine = await createBuiltinEngine(new Uint8Array(weights), tags.length, {});
  try {
    const { unique, positions } = uniqueWindows(windows);
    const blocks = await engine.run(unique);
    if (blocks.length !== unique.length) throw new Error();
    const logits = positions.map(i => blocks[i]!);
    // bestTags assumes a complete finite block per window, otherwise it can silently select O.
    if (logits.length !== windows.length || windows.some(({ ids }, i) => {
      const row = logits[i];
      return row?.length !== ids.length * tags.length || !row.every(Number.isFinite);
    })) throw new Error();
    const predictions = bestTags(encoding.ids.length, windows, logits, tags.length);
    return decodeSpans(text, encoding, predictions, tags);
  } finally {
    await engine.dispose();
  }
}

export async function scanLocal(text: unknown): Promise<ScanReply> {
  try {
    if (typeof text !== 'string' || text.length > MAX_TEXT_LENGTH || /[\ud800-\udfff]/u.test(text)) {
      return { ok: false };
    }
    const rules = scan(text);
    if (!rules.ok || rules.value.length > MAX_HITS) return { ok: false };
    const hits: Hit[] = rules.value.map(({ start, end, kind }) => ({
      start, end, category: kind, source: 'rule',
    }));
    for (const { start, end, label } of await predict(text)) {
      const category = labels.find(name => name === label);
      if (!category || hits.length >= MAX_HITS) return { ok: false };
      hits.push({ start, end, category, source: 'model' });
    }
    if (hits.some(({ start, end }) =>
      start >= end || !isBoundary(text, start) || !isBoundary(text, end))) {
      return { ok: false };
    }
    hits.sort((a, b) => a.start - b.start || b.end - a.end);
    return { ok: true, hits };
  } catch {
    return { ok: false };
  }
}
