import { wasm } from './wasm.ts';

interface Kernel extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  __stack_pointer: WebAssembly.Global;
  input(): number;
  output(): number;
  weights(): number;
  size(): number;
  init(): number;
  run(n: number): void;
}

function invalid(): never {
  throw new Error('ENCODER_UNAVAILABLE');
}

/** The caller verifies the packaged weight digest and clears the returned CLS after use. */
export async function createEncoder(bytes: ArrayBuffer) {
  const binary = Uint8Array.from(atob(wasm), c => c.charCodeAt(0));
  const { instance } = await WebAssembly.instantiate(binary, { math: { exp: Math.exp } });
  const kernel = instance.exports as Kernel;
  if (bytes.byteLength !== kernel.size()) invalid();

  const memory = kernel.memory.buffer;
  const start = kernel.weights();
  new Uint8Array(memory, start, bytes.byteLength).set(new Uint8Array(bytes));
  if (!kernel.init()) invalid();

  const scratch = new Uint8Array(memory, 0, start);
  const input = new Uint32Array(memory, kernel.input(), 128);
  const output = new Float32Array(memory, kernel.output(), 312);
  const stackTop = kernel.__stack_pointer.value;
  let busy = false;

  return {
    embed(ids: number[]): Float32Array {
      if (busy) invalid();
      busy = true;
      try {
        if (!Array.isArray(ids)) invalid();
        const n = ids.length;
        if (!Number.isInteger(n) || n < 3 || n > input.length) invalid();
        for (let i = 0; i < n; ++i) {
          const id = ids[i];
          if (id === undefined || !Number.isInteger(id) || id < 0 || id >= 83828) invalid();
          input[i] = id;
        }
        if (input[0] !== 2 || input[n - 1] !== 3) invalid();
        kernel.run(n);
        if (!output.every(Number.isFinite)) invalid();
        return output.slice();
      } catch {
        return invalid();
      } finally {
        scratch.fill(0);
        // A trapped import skips the C function epilogue.
        kernel.__stack_pointer.value = stackTop;
        busy = false;
      }
    },
  };
}
