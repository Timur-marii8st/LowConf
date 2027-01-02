import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import { browser } from 'wxt/browser';
import vocabulary from '../../../ner-assets/newmean/tokenizer.web.json?raw';
import { screenWithSemantics } from '../ensemble';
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
    const cores = globalThis.navigator?.hardwareConcurrency ?? 1;
    const lanes = unique.length < 6 || cores < 4 ? 1 : cores >= 8 && unique.length >= 12 ? 3 : 2;
    const type = lanes === 1 ? 'NER_WINDOW' : 'NER_PARALLEL';
    let cursor = 0;
    let failed = false;
    async function consume() {
      try {
        while (!failed && !signal.aborted && cursor < unique.length) {
          const index = cursor++;
          const { ids } = unique[index]!;
          const reply: unknown = await browser.runtime.sendMessage({ type, ids, revision });
          if (signal.aborted || !Array.isArray(reply) || reply.length !== ids.length - 2 ||
              Array.from(reply).some(tag => !Number.isInteger(tag) || tag < 0 || tag >= tags.length)) {
            throw new Error();
          }
          results[index] = reply;
        }
      } catch {
        failed = true;
        throw new Error();
      }
    }
    await Promise.all(Array.from({ length: lanes }, consume));
    if (failed || signal.aborted || results.length !== unique.length) return 'error';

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
    const business = await screenWithSemantics(text, 'automatic', async ids => {
      if (signal.aborted) throw new Error();
      const decision: unknown = await browser.runtime.sendMessage({ type: 'SEMANTIC_WINDOW', ids, revision });
      if (signal.aborted) throw new Error();
      return decision;
    });
    if (signal.aborted) return 'error';
    if (business.length > MAX_HITS || business.some(({ start, end }) =>
      start >= end || !isBoundary(text, start) || !isBoundary(text, end))) return 'error';
    if (business.length) return 'business';
    return shouldWarn(text, hits) ? 'warn' : 'clean';
  } catch {
    return 'error';
  }
}
