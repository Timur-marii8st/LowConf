import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import { browser } from 'wxt/browser';
import vocabulary from '../../../ner-assets/newmean/tokenizer.web.json?raw';
import { detectBusiness } from '../business';
import { isBoundary, labels, MAX_HITS, tags, verifyBytes } from '../engine/assets';
import { uniqueWindows } from '../engine/windows';
import { shouldWarn } from '../precision';
import type { Hit } from '../protocol';
import { decodeSpans, makeWindows } from '../vendor/decode.js';
import { Tokenizer } from '../vendor/tokenizer.js';

let tokenizer: Tokenizer | undefined;

async function encode(text: string) {
  if (!tokenizer) {
    await verifyBytes('tokenizer.web.json', new TextEncoder().encode(vocabulary).buffer);
    tokenizer = new Tokenizer(JSON.parse(vocabulary));
  }
  try {
    return tokenizer.encode(text);
  } finally {
    tokenizer.clearCache();
  }
}

export async function screen(text: string, signal: AbortSignal, revision: string): Promise<'clean' | 'warn' | 'business' | 'error'> {
  try {
    if (signal.aborted || text.length > MAX_TEXT_LENGTH || /[\ud800-\udfff]/u.test(text)) return 'error';
    const encoding = await encode(text);
    if (!encoding.ids.length) return text.trim() ? 'error' : 'clean';
    const windows = makeWindows(encoding.ids, 0, 2, 256, 64);
    const { unique, positions } = uniqueWindows(windows);
    const results: number[][] = [];
    for (const { ids } of unique) {
      if (signal.aborted) return 'error';
      const reply: unknown = await browser.runtime.sendMessage({ type: 'NER_WINDOW', ids, revision });
      if (signal.aborted || !Array.isArray(reply) || reply.length !== ids.length - 2 ||
          Array.from(reply).some(tag => !Number.isInteger(tag) || tag < 0 || tag >= tags.length)) return 'error';
      results.push(reply);
    }

    // Same overlap tie-break as bestTags: prefer the larger distance from an edge.
    const predictions = new Int32Array(encoding.ids.length).fill(-1);
    const distance = new Int32Array(encoding.ids.length).fill(-1);
    windows.forEach(({ start }, i) => {
      const row = results[positions[i]!]!;
      row.forEach((tag, j) => {
        const d = Math.min(j, row.length - 1 - j);
        if (d > distance[start + j]!) {
          predictions[start + j] = tag;
          distance[start + j] = d;
        }
      });
    });
    if (predictions.includes(-1)) return 'error';
    const hits: Hit[] = [];
    for (const { start, end, label } of decodeSpans(text, encoding, predictions, tags)) {
      const category = labels.find(name => name === label);
      if (!category || hits.length >= MAX_HITS || start >= end ||
          !isBoundary(text, start) || !isBoundary(text, end)) return 'error';
      hits.push({ start, end, category, source: 'model' });
    }
    const business = detectBusiness(text);
    if (business.length > MAX_HITS || business.some(({ start, end }) =>
      start >= end || !isBoundary(text, start) || !isBoundary(text, end))) return 'error';
    if (business.length) return 'business';
    return shouldWarn(text, hits) ? 'warn' : 'clean';
  } catch {
    return 'error';
  }
}
