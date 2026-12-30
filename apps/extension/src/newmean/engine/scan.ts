import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import { scan } from '@lovconf/detection';
import type { Hit, ScanReply } from '../protocol';
import { bestTags, decodeSpans, makeWindows } from '../vendor/decode.js';
import { createBuiltinEngine } from '../vendor/engines/builtin.js';
import { Tokenizer } from '../vendor/tokenizer.js';
import type { Label } from '../vendor/types.js';

const MAX_HITS = 256;
const digests = {
  'model_q4e.onnx': 'a84ba05d2e98e51c6d1a10cc898285862e98c02e1c5604f0a1be0e367e46c6ad',
  'tokenizer.web.json': '11838f41d00124e43170c8f4e6d025ac5ea301ffee40bc0508b1a412c4fbf11d',
};

// Classifier row order in pii-medium 1.1.0.
const labels: Label[] = [
  'PERSON', 'PERSON_L2', 'EMAIL', 'PHONE', 'ADDRESS', 'ID_NUMBER', 'FINANCIAL',
  'ORG', 'USERNAME', 'URL', 'URL_L2', 'DATE_OF_BIRTH', 'SECRET',
];
const tags = ['O', ...labels.flatMap(label => [`B-${label}`, `I-${label}`])];

async function loadAsset(name: keyof typeof digests): Promise<ArrayBuffer> {
  const { origin } = self.location;
  if (!/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) throw new Error();
  const response = await fetch(`${origin}/newmean/${name}`, {
    mode: 'same-origin', redirect: 'error', credentials: 'omit', cache: 'no-store',
  });
  if (!response.ok) throw new Error();
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  if (hex !== digests[name]) throw new Error();
  return bytes;
}

async function predict(text: string) {
  const [weights, vocabulary] = await Promise.all([
    loadAsset('model_q4e.onnx'), loadAsset('tokenizer.web.json'),
  ]);
  const tokenizer = new Tokenizer(JSON.parse(new TextDecoder().decode(vocabulary)));
  const encoding = tokenizer.encode(text);
  const windows = makeWindows(encoding.ids, tokenizer.bosId, tokenizer.eosId, 256, 64);
  const engine = await createBuiltinEngine(new Uint8Array(weights), tags.length, {});
  try {
    const logits = await engine.run(windows);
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

function isBoundary(text: string, offset: number): boolean {
  // A supplementary code point starting immediately before this offset straddles it.
  return Number.isInteger(offset) && offset >= 0 && offset <= text.length &&
    (text.codePointAt(offset - 1) ?? 0) <= 0xffff;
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
