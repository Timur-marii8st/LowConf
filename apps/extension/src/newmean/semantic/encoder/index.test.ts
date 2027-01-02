import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { createEncoder } from './index';

async function model() {
  const url = new URL('../../../../ner-assets/rubert/encoder.bin', import.meta.url);
  const bytes = await readFile(url);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

const short = [2, 83827, 3];
const full = [2, ...Array.from({ length: 125 }, (_, i) => (i + 1) * 7919 % 83828), 83827, 3];

it('returns independent normalized CLS vectors at both window limits', async () => {
  const encoder = await createEncoder(await model());
  const a = encoder.embed(short);
  const b = encoder.embed(full);
  expect(a.length).toBe(312);
  expect(Math.hypot(...a)).toBeCloseTo(1, 5);
  expect(Math.hypot(...b)).toBeCloseTo(1, 5);
  // NumPy, unquantized checkpoint, same two synthetic sequences.
  const dot = a.reduce((sum, component, i) => sum + component * b[i]!, 0);
  expect(Math.abs(dot - 0.37007874)).toBeLessThan(0.02);
  const encoderCopy = encoder.embed(short);
  expect(a.every((v, i) => v === encoderCopy[i])).toBe(true);
});

it('rejects invalid lengths, framing, and out-of-vocabulary or noninteger IDs', async () => {
  const encoder = await createEncoder(await model());
  for (const ids of [[], [2, 3], [2, ...full], [1, 0, 3], [2, 0, 4], [2, -1, 3],
    [2, 83828, 3], [2, 0.1, 3], [2, NaN, 3], [2, Infinity, 3]]) {
    expect(() => encoder.embed(ids)).toThrow('ENCODER_UNAVAILABLE');
  }
  expect(encoder.embed([2, 0, 3]).length).toBe(312);
});

it('rejects truncated or incompatible assets', async () => {
  await expect(createEncoder(new ArrayBuffer(16))).rejects.toThrow('ENCODER_UNAVAILABLE');
  const bytes = await model();
  new Uint8Array(bytes)[0] = 0;
  await expect(createEncoder(bytes)).rejects.toThrow('ENCODER_UNAVAILABLE');
});

it('clears the entire WASM working set and stack after success, rejection and interruption', async () => {
  const instantiate = vi.spyOn(WebAssembly, 'instantiate');
  const exp = vi.spyOn(Math, 'exp');
  try {
    const encoder = await createEncoder(await model());
    const { instance } = await instantiate.mock.results[0]!.value as WebAssembly.WebAssemblyInstantiatedSource;
    const memory = instance.exports.memory as WebAssembly.Memory;
    const stack = instance.exports.__stack_pointer as WebAssembly.Global;
    const stackTop = stack.value;
    const clean = Buffer.from(new Uint8Array(memory.buffer));
    encoder.embed(full);
    expect(clean.equals(new Uint8Array(memory.buffer))).toBe(true);
    expect(() => encoder.embed([2, 1, -1])).toThrow('ENCODER_UNAVAILABLE');
    expect(clean.equals(new Uint8Array(memory.buffer))).toBe(true);
    exp.mockImplementationOnce(() => { throw new Error('test interruption'); });
    expect(() => encoder.embed(short)).toThrow('ENCODER_UNAVAILABLE');
    expect(clean.equals(new Uint8Array(memory.buffer))).toBe(true);
    expect(stack.value).toBe(stackTop);
    expect(Math.hypot(...encoder.embed(short))).toBeCloseTo(1, 5);
  } finally {
    exp.mockRestore();
    instantiate.mockRestore();
  }
});
