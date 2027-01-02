import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as decoder from '../vendor/decode.js';
import * as builtin from '../vendor/engines/builtin.js';
import { scanLocal } from './scan';

const origin = `chrome-extension://${'a'.repeat(32)}`;
const model = `${origin}/newmean/model_q4e.onnx`;
const tokenizer = `${origin}/newmean/tokenizer.web.json`;

async function readAsset(url: string) {
  if (url !== origin + '/rubert/encoder.bin' && url !== model && url !== tokenizer) throw new Error();
  const file = new URL(`../../../ner-assets/${url.slice(origin.length + 1)}`, import.meta.url);
  return new Response(await readFile(file));
}

beforeEach(() => {
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', vi.fn(readAsset));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('runs packaged Medium beyond the first window at the UTF-16 limit', async () => {
  const name = 'Иван Иванов';
  const email = 'alice@example.com';
  const text = ('ok '.repeat(350) + `😀 Меня зовут ${name}, почта ${email}.`).padStart(32_768);
  const personRange = { start: text.indexOf(name), end: text.indexOf(name) + name.length };
  const emailRange = { start: text.indexOf(email), end: text.indexOf(email) + email.length };
  expect(await scanLocal(text)).toEqual({ ok: true, hits: [
    { ...personRange, category: 'PERSON', source: 'model' },
    { ...emailRange, category: 'EMAIL', source: 'rule' },
    { ...emailRange, category: 'EMAIL', source: 'model' },
  ] });
  const options = { mode: 'same-origin', redirect: 'error', credentials: 'omit', cache: 'no-store' };
  expect(vi.mocked(fetch).mock.calls).toEqual([[model, options], [tokenizer, options]]);
}, 15_000);

it('rejects invalid requests, malformed UTF-16, excess text or rules before loading assets', async () => {
  for (const data of [{}, null, '\ud800', '\udfff', '😀'.repeat(16_384) + 'x', 'a@example.com '.repeat(257)]) {
    expect(await scanLocal(data)).toEqual({ ok: false });
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('never loads assets outside the extension', async () => {
  vi.stubGlobal('self', { location: { origin: 'https://example.com' } });
  expect(await scanLocal('test')).toEqual({ ok: false });
  expect(fetch).not.toHaveBeenCalled();
});

it.each([model, tokenizer])('rejects a modified %s before inference', async target => {
  const create = vi.spyOn(builtin, 'createBuiltinEngine');
  vi.stubGlobal('fetch', async (url: string) => {
    const response = await readAsset(url);
    if (url !== target) return response;
    // A trailing space even leaves the tokenizer valid JSON.
    return new Response(new Blob([await response.arrayBuffer(), ' ']));
  });
  expect(await scanLocal('a@example.com')).toEqual({ ok: false });
  expect(create).not.toHaveBeenCalled();
});

it('returns no partial results when WASM outputs are incomplete', async () => {
  const dispose = vi.fn(async () => {});
  vi.spyOn(builtin, 'createBuiltinEngine').mockResolvedValue({
    name: 'builtin', run: async () => [new Float32Array(0)], dispose,
  });
  expect(await scanLocal('a@example.com')).toEqual({ ok: false });
  expect(dispose).toHaveBeenCalledOnce();
});

it.each([[1, 2], [0, 1], [0, 3], [0, 0], [0, 0.5]])('rejects invalid UTF-16 spans %i..%i', async (start, end) => {
  vi.spyOn(decoder, 'decodeSpans').mockReturnValue([{ start, end, label: 'PERSON', source: 'model' }]);
  expect(await scanLocal('😀')).toEqual({ ok: false });
});

it('allows exactly 256 hits and rejects overflow without truncation', async () => {
  const spans = Array.from({ length: 256 }, (_, start) => ({
    start, end: start + 1, label: 'PERSON', source: 'model' as const,
  }));
  vi.spyOn(decoder, 'decodeSpans').mockReturnValue(spans);
  const text = 'x'.repeat(256);
  const reply = await scanLocal(text);
  expect(reply.ok && reply.hits.length).toBe(256);
  expect(await scanLocal(text + ' a@example.com')).toEqual({ ok: false });
});

it('takes only the first worker message and suppresses exception details', async () => {
  const worker = Object.assign(new EventTarget(), {
    location: { origin }, postMessage: vi.fn(), close: vi.fn(),
  });
  vi.stubGlobal('self', worker);
  vi.mocked(fetch).mockRejectedValue(new Error('synthetic sensitive detail'));
  await import('./scan.worker');
  worker.dispatchEvent(new MessageEvent('message', { data: 'test' }));
  worker.dispatchEvent(new MessageEvent('message', { data: null }));
  await vi.waitFor(() => expect(worker.close).toHaveBeenCalledOnce());
  expect(worker.postMessage.mock.calls).toEqual([[{ ok: false }]]);
});
