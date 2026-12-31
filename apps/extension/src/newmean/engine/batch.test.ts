import { afterEach, expect, it, vi } from 'vitest';
import type { Window } from '../vendor/decode.js';
import type { Engine } from '../vendor/engines/engine.js';
import { tags } from './assets';
import { runBatches } from './batch';

const windows = Array.from({ length: 14 }, (_, i) => ({ ids: [0, i, 2], start: i }));
const buffers = new ArrayBuffer(16);
const blocks = (ids: number[][]) => ids.map(row => new Float32Array(row.length * tags.length).fill(row[1]!));
const engine: Engine = {
  name: 'builtin', run: async (batch: Window[]) => blocks(batch.map(w => w.ids)), dispose: async () => {},
};

function simulate(cores: number, reply: (ids: number[][]) => unknown = blocks) {
  const close = vi.fn();
  vi.stubGlobal('navigator', { hardwareConcurrency: cores });
  vi.stubGlobal('Worker', class {
    onmessage!: (e: { data: unknown }) => void;
    terminate = close;
    postMessage(input: { ids: number[][]; weights: ArrayBuffer }) {
      if (Object.keys(input).sort().join() !== 'ids,weights' || input.weights !== buffers) throw new Error();
      queueMicrotask(() => this.onmessage({ data: reply(input.ids) }));
    }
  });
  return close;
}

afterEach(() => vi.unstubAllGlobals());

it.each([[1, 0], [4, 1], [16, 2]] as const)('keeps reference order with %i logical cores', async (cores, children) => {
  const terminated = simulate(cores);
  const result = await runBatches(engine, buffers, windows);
  expect(result.every((row, i) => row.every(x => x === i))).toBe(true);
  expect(result.length).toBe(windows.length);
  expect(terminated).toHaveBeenCalledTimes(children);
});

it('does not clone weights for short jobs', async () => {
  const terminated = simulate(12);
  await runBatches(engine, buffers, windows.slice(0, 3));
  expect(terminated).not.toHaveBeenCalled();
});

it('fails the whole scan and stops all children on missing or invalid blocks', async () => {
  for (const bad of [() => null, () => [], (ids: number[][]) => blocks(ids).map(row => row.fill(NaN))]) {
    const terminated = simulate(16, bad);
    await expect(runBatches(engine, buffers, windows)).rejects.toThrow();
    expect(terminated).toHaveBeenCalledTimes(2);
  }
});
