import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { WASM as reference } from '../../../../../tools/newmean/wasm-relaxed';
import { WASM } from '../vendor/engines/wasm-relaxed.js';
import { createBuiltinEngine, relaxedSimdSupported } from '../vendor/engines/builtin.js';
import type { Engine } from '../vendor/engines/engine.js';
import { tags } from './assets';

async function upstreamEngine(model: Uint8Array) {
  vi.resetModules();
  const instantiate = vi.spyOn(WebAssembly, 'instantiate');
  vi.doMock('../vendor/engines/wasm-relaxed.js', () => ({ WASM: reference }));
  try {
    const upstream = await import('../vendor/engines/builtin.js');
    const engine = await upstream.createBuiltinEngine(model, tags.length, { relaxedSimd: true });
    expect(Buffer.from(instantiate.mock.calls[0]![0] as Uint8Array).toString('base64') === reference).toBe(true);
    return engine;
  } finally {
    instantiate.mockRestore();
    vi.doUnmock('../vendor/engines/wasm-relaxed.js');
    vi.resetModules();
  }
}

async function timed(engine: Engine, ids: number[], samples: number[]) {
  const start = performance.now();
  const [values] = await engine.run([{ ids }]);
  samples.push(performance.now() - start);
  expect(values?.length).toBe(ids.length * tags.length);
  return Buffer.from(values!.buffer, values!.byteOffset, values!.byteLength);
}

const median = (ms: number[]) => ms.sort((a, b) => a - b)[Math.floor(ms.length / 2)]!.toFixed(2);

it.runIf(relaxedSimdSupported())('matches every upstream relaxed SIMD logit bit for bit', async () => {
  expect(WASM === reference).toBe(false);
  expect(WebAssembly.Module.imports(new WebAssembly.Module(Buffer.from(WASM, 'base64')))).toHaveLength(0);
  const model = await readFile(new URL('../../../ner-assets/newmean/model_q4e.onnx', import.meta.url));
  const baseline = await upstreamEngine(model);
  const optimized = await createBuiltinEngine(model, tags.length, { relaxedSimd: true });
  const benchmark = process.env.LOVCONF_GEMM_BENCH === '1';
  if (benchmark) {
    const warmup = [{ ids: Array<number>(32).fill(7) }];
    for (let i = 0; i < 3; i++) {
      await baseline.run(warmup);
      await optimized.run(warmup);
    }
  }
  try {
    for (const length of [2, 3, 4, 5, 6, 7, 8, 17, 64, 255, 256]) {
      const before: number[] = [];
      const after: number[] = [];
      for (let i = 0; i < (benchmark ? 11 : 1); i++) {
        const ids = Array.from({ length }, (_, j) => (j * 5179 + length * 19 + i) % 35298);
        ids[0] = 0;
        ids[length - 1] = 2;
        const a = () => timed(baseline, ids, before);
        const b = () => timed(optimized, ids, after);
        const [left, right] = i % 2 ? [await b(), await a()] : [await a(), await b()];
        expect(left.equals(right)).toBe(true);
      }
      if (benchmark) {
        console.info({ length, upstreamMs: median(before), optimizedMs: median(after) });
      }
    }
  } finally {
    await baseline.dispose();
    await optimized.dispose();
  }
}, 60_000);
