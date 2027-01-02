import { readFile } from 'node:fs/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { screen } from './client';
import { infer } from './infer';

const send = vi.hoisted(() => vi.fn());
vi.mock('wxt/browser', () => ({ browser: { runtime: { sendMessage: send } } }));

afterEach(() => {
  send.mockReset();
  vi.unstubAllGlobals();
});

it('rejects invalid IDs, malformed boundaries and oversize inputs before loading weights', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  for (const ids of [null, [], [0, 2], [1, 7, 2], [0, 7, 3], [0, 35298, 2], [0, -1, 2],
    [0, 0.1, 2], [0, '1', 2], [0, ...Array(255).fill(1), 2]]) {
    await expect(infer(ids)).rejects.toThrow();
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('fails closed on broken tag blocks, cancellation and extension disconnect', async () => {
  const controller = new AbortController();
  const run = () => screen('Сколько будет два плюс два?', controller.signal, 'revision');
  for (const result of [null, false, {}, [], [0], -1, 27, 0.5]) {
    send.mockImplementationOnce(({ ids }) =>
      typeof result === 'number' ? Array(ids.length - 2).fill(result) : result);
    expect(await run()).toBe('error');
  }
  send.mockRejectedValueOnce(new Error());
  expect(await run()).toBe('error');
  send.mockImplementationOnce(({ ids }) => {
    controller.abort();
    return Array(ids.length - 2).fill(0);
  });
  expect(await run()).toBe('error');
  send.mockClear();
  expect(await run()).toBe('error');
  expect(send).not.toHaveBeenCalled();
});

it('reuses weights but only deduplicates identical token windows within one submission', async () => {
  const origin = 'chrome-extension://' + 'a'.repeat(32);
  vi.stubGlobal('self', { location: { origin } });
  const fetch = vi.fn(async (url: string) => {
    if (url !== origin + '/newmean/model_q4e.onnx') throw new Error();
    return new Response(await readFile(new URL('../../../ner-assets/newmean/model_q4e.onnx', import.meta.url)));
  });
  vi.stubGlobal('fetch', fetch);
  send.mockImplementation(async (request) => {
    if (Object.keys(request).sort().join() !== 'ids,revision,type' ||
        request.type !== 'NER_WINDOW' || request.revision !== 'revision') throw new Error();
    return infer(request.ids);
  });
  const run = () => screen('ok '.repeat(1900) + 'Меня зовут Иван Иванов.', new AbortController().signal, 'revision');
  expect(await run()).toBe('warn');
  const first = send.mock.calls.length;
  expect(first).toBeGreaterThan(1);
  expect(first).toBeLessThan(6);
  expect(await run()).toBe('warn');
  expect(send.mock.calls.length).toBe(2 * first);
  expect(fetch).toHaveBeenCalledOnce();
}, 20_000);

it('stops scheduling parallel windows on a malformed result even with another response pending', async () => {
  vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
  let finish!: () => void;
  let count = 0;
  let valid = true;
  send.mockImplementation(({ type, ids, revision }) => {
    valid &&= type === 'NER_PARALLEL' && revision === 'current';
    count++;
    if (count === 1) return new Promise(resolve => {
      const length = ids.length - 2;
      finish = () => resolve(Array(length).fill(0));
    });
    return null;
  });
  const body = Array.from({ length: 720 }, (_, i) => 'Раздел ' + i + '.').join(' ');
  expect(await screen(body, new AbortController().signal, 'current')).toBe('error');
  expect(valid).toBe(true);
  expect(count).toBe(2);
  finish();
  await Promise.resolve();
  expect(count).toBe(2);
});

it('stops a send when the commercial classifier fails after a valid token check', async () => {
  const branch = await import('../ensemble/features');
  const predict = vi.spyOn(branch, 'score').mockImplementation(() => { throw new Error(); });
  send.mockImplementation(({ ids }) => Array(ids.length - 2).fill(0));
  try {
    const text = 'Наш совет директоров одобрил продажу подразделения «Яхонт».';
    expect(await screen(text, new AbortController().signal, 'current')).toBe('error');
    expect(send).toHaveBeenCalled();
    expect(predict).toHaveBeenCalledOnce();
  } finally {
    predict.mockRestore();
  }
});
