import type { Window } from '../vendor/decode.js';
import type { Engine } from '../vendor/engines/engine.js';
import { tags } from './assets';

function child(worker: Worker, weights: ArrayBuffer, batch: Window[]): Promise<Float32Array[]> {
  return new Promise((resolve, reject) => {
    worker.onerror = event => {
      event.preventDefault();
      reject(new Error());
    };
    worker.onmessageerror = () => reject(new Error());
    worker.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (Array.isArray(data)) resolve(data);
      else reject(new Error());
    };
    worker.postMessage({ weights, ids: batch.map(window => window.ids) });
  });
}

// Parallelize only the manual checker, which runs in its own extension worker.
// Keep the original window order, overlap and logits. Never skip a failed batch.
export async function runBatches(engine: Engine, weights: ArrayBuffer, windows: Window[]) {
  const cores = typeof Worker === 'function' ? navigator.hardwareConcurrency : 1;
  const lanes = windows.length < 6 || !Number.isFinite(cores) || cores < 4 ? 1 : cores >= 8 && windows.length >= 12 ? 3 : 2;
  const workers: Worker[] = [];
  try {
    const width = Math.ceil(windows.length / lanes);
    const jobs: Promise<Float32Array[]>[] = [];
    for (let offset = width; offset < windows.length; offset += width) {
      const worker = new Worker(new URL('./batch.worker.ts', import.meta.url), { type: 'module' });
      workers.push(worker);
      jobs.push(child(worker, weights, windows.slice(offset, offset + width)));
    }
    const chunks = await Promise.all([engine.run(windows.slice(0, width)), ...jobs]);
    const blocks = chunks.flat();
    if (chunks.some((rows, i) => rows.length !== Math.min(width, windows.length - i * width)) ||
        blocks.length !== windows.length || windows.some(({ ids }, i) => {
          const row = blocks[i];
          return !(row instanceof Float32Array) || row.length !== ids.length * tags.length ||
            !row.every(Number.isFinite);
        })) throw new Error();
    return blocks;
  } finally {
    for (const worker of workers) worker.terminate();
  }
}
