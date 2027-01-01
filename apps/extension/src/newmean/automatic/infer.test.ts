import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { tags } from '../engine/assets';
import { createBuiltinEngine, relaxedSimdSupported } from '../vendor/engines/builtin.js';

const variants = relaxedSimdSupported() ? [false, true] : [false];

it.each(variants)('resets the entire Medium heap between windows (relaxed SIMD %s)', async relaxedSimd => {
  const model = await readFile(new URL('../../../ner-assets/newmean/model_q4e.onnx', import.meta.url));
  const wasm = vi.spyOn(WebAssembly, 'instantiate');
  try {
    const engine = await createBuiltinEngine(model, tags.length, { relaxedSimd });
    const { instance } = await wasm.mock.results[0]!.value as WebAssembly.WebAssemblyInstantiatedSource;
    const memory = instance.exports.memory as WebAssembly.Memory;
    const pristine = Buffer.from(new Uint8Array(memory.buffer));
    const short = { ids: [0, 35_297, 2] };
    const long = { ids: [0, ...Array.from({ length: 254 }, (_, i) => (i * 5179) % 35_298), 2] };
    const [first] = await engine.run([short]);
    await engine.run([long, short]);
    expect(pristine.equals(new Uint8Array(memory.buffer))).toBe(true);
    await expect(engine.run([long, { ids: [...long.ids, 2] }])).rejects.toThrow();
    expect(pristine.equals(new Uint8Array(memory.buffer))).toBe(true);
    const [again] = await engine.run([short]);
    expect(Buffer.from(first!.buffer).equals(new Uint8Array(again!.buffer))).toBe(true);

    // Unexpectedly grown memory must also be wiped, and the request must fail.
    memory.grow(1);
    new Uint8Array(memory.buffer, pristine.length).fill(1);
    await expect(engine.run([short])).rejects.toThrow('Unexpected inference memory growth');
    expect(pristine.equals(new Uint8Array(memory.buffer, 0, pristine.length))).toBe(true);
    expect(new Uint8Array(memory.buffer, pristine.length).every(byte => byte === 0)).toBe(true);
    await engine.dispose();
  } finally {
    wasm.mockRestore();
  }
}, 15_000);
