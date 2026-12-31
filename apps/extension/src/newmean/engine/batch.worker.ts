import type { Window } from '../vendor/decode.js';
import { createBuiltinEngine } from '../vendor/engines/builtin.js';
import { tags } from './assets';

// Private one-shot child of scan.worker. The parent verifies the weights before cloning.
// Never receive source text or offsets, expose a URL to a page, or reuse a job.
self.addEventListener('message', async ({ data }: MessageEvent<{ weights: ArrayBuffer; ids: number[][] }>) => {
  try {
    const engine = await createBuiltinEngine(new Uint8Array(data.weights), tags.length, {});
    let blocks: Float32Array[];
    try {
      const windows: Window[] = data.ids.map(ids => ({ ids, start: 0 }));
      blocks = await engine.run(windows);
    } finally {
      await engine.dispose();
    }
    self.postMessage(blocks, { transfer: blocks.map(row => row.buffer) });
  } catch {
    self.postMessage(null);
  } finally {
    self.close();
  }
}, { once: true });
