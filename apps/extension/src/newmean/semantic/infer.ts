import { loadAsset } from '../engine/assets';
import { createEncoder } from './encoder';
import { classifyVector } from './decision';

async function initialize() {
  return createEncoder(await loadAsset('encoder.bin'));
}

let loaded: ReturnType<typeof initialize> | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;

// Only the immutable model is shared. The synchronous WASM call clears its
// scratch area before returning, including when a window is rejected.
export async function inferSemantic(ids: unknown): Promise<'raise' | 'lower' | 'keep'> {
  if (!Array.isArray(ids) || ids.length < 3 || ids.length > 128 || ids[0] !== 2 ||
      ids.at(-1) !== 3 || Array.from(ids).some(id => !Number.isInteger(id) || id < 0 || id >= 83_828)) {
    throw new Error();
  }
  clearTimeout(expiry);
  const instance = loaded ??= initialize();
  let vector: Float32Array | undefined;
  try {
    const engine = await instance;
    vector = engine.embed(ids);
    return classifyVector(vector);
  } catch {
    if (loaded === instance) loaded = undefined;
    throw new Error();
  } finally {
    vector?.fill(0);
    ids.fill(0);
    if (loaded === instance) {
      clearTimeout(expiry);
      expiry = setTimeout(() => { loaded = undefined; }, 20_000);
    }
  }
}
