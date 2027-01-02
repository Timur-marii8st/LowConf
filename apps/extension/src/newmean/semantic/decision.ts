import { head } from './head.ts';

// Shared by the extension and the offline stack trainer.
export function classifyVector(vector: Float32Array) {
  if (vector.length !== head.weights.length || !(head.low < 0 && head.high > 0)) throw new Error();
  let value = head.bias;
  let norm = 0;
  for (let j = 0; j < vector.length; j++) {
    norm += vector[j]! ** 2;
    value += head.weights[j]! * vector[j]!;
  }
  if (!Number.isFinite(value) || Math.abs(norm - 1) > 0.001) throw new Error();
  return value >= head.high ? 'raise' : value <= head.low ? 'lower' : 'keep';
}
