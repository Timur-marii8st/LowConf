import { loadAsset, tags } from '../engine/assets';
import { bestTags } from '../vendor/decode.js';
import { createBuiltinEngine } from '../vendor/engines/builtin.js';

async function initialize() {
  const weights = await loadAsset('model_q4e.onnx');
  return createBuiltinEngine(new Uint8Array(weights), tags.length, {});
}

let loaded: ReturnType<typeof initialize> | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;

// Only the packaged model is warm. No inference results are reused across requests.
export async function infer(ids: unknown): Promise<number[]> {
  // Special tokens and vocabulary size of the pinned tokenizer.
  if (!Array.isArray(ids) || ids.length < 3 || ids.length > 256 || ids[0] !== 0 ||
      ids.at(-1) !== 2 || Array.from(ids).some(id => !Number.isInteger(id) || id < 0 || id >= 35_298)) {
    throw new Error();
  }
  clearTimeout(expiry);
  const instance = loaded ??= initialize();
  try {
    const engine = await instance;
    const windows = [{ ids, start: 0 }];
    const logits = await engine.run(windows);
    if (logits.length !== 1 || logits[0]?.length !== ids.length * tags.length ||
        !logits[0].every(Number.isFinite)) throw new Error();
    return Array.from(bestTags(ids.length - 2, windows, logits, tags.length));
  } catch {
    if (loaded === instance) loaded = undefined;
    throw new Error();
  } finally {
    if (loaded === instance) {
      clearTimeout(expiry);
      expiry = setTimeout(() => {
        loaded = undefined;
        void instance.then(engine => engine.dispose()).catch(() => {});
      }, 20_000);
    }
  }
}
