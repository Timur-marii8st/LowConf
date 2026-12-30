import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { createBuiltinEngine } from '../vendor/engines/builtin.js';
import { tags } from './assets';

it('restores all cached WASM memory on successful and interrupted batches', async () => {
  const wasm = vi.spyOn(WebAssembly, 'instantiate');
  try {
    const model = await readFile(new URL('../../../ner-assets/newmean/model_q4e.onnx', import.meta.url));
    const engine = await createBuiltinEngine(model, tags.length, {});
    const { instance } = await wasm.mock.results[0]!.value as WebAssembly.WebAssemblyInstantiatedSource;
    const memory = instance.exports.memory as WebAssembly.Memory;
    const clean = Buffer.from(new Uint8Array(memory.buffer));
    const window = { ids: [0, ...Array<number>(254).fill(7), 2] };
    await engine.run([window]);
    expect(clean.equals(new Uint8Array(memory.buffer))).toBe(true);
    await expect(engine.run([window, { ids: Array<number>(257).fill(3) }])).rejects.toThrow();
    expect(clean.equals(new Uint8Array(memory.buffer))).toBe(true);
    await engine.dispose();
  } finally {
    wasm.mockRestore();
  }
});
