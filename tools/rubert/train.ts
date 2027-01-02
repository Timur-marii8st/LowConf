import { contrasts } from './contrasts.ts';
// Run with Node 24. Train only on synthetic Russian development data.
// The weights and tokenizer used here are the exact packaged inference paths.
import { readFile, writeFile } from 'node:fs/promises';
import { trainRU, devRU } from '../business/data/ru.ts';
import { additional } from '../business/data/additional.ts';
import { routine } from '../business/data/context.ts';
import { ordinary } from '../business/data/ordinary.ts';
import { createEncoder } from '../../apps/extension/src/newmean/semantic/encoder/index.ts';
import { encode, CLS, SEP } from '../../apps/extension/src/newmean/semantic/tokenizer/index.ts';

const raw = await readFile('apps/extension/ner-assets/rubert/encoder.bin');
const engine = await createEncoder(Uint8Array.from(raw).buffer);
function example(text: string, label: number) {
  const tokens = encode(text);
  if (!tokens.length || tokens.length > 126) throw new Error();
  return { vector: engine.embed([CLS, ...tokens, SEP]), label };
}
function dataset(pairs: readonly (readonly [string, string])[], negatives: readonly string[]) {
  return [
    ...pairs.flatMap(([p, n]) => [example(p, 1), example(n, 0)]),
    ...negatives.filter(t => /[а-яё]/iu.test(t)).map(t => example(t, 0)),
  ];
}
const train = dataset([...trainRU, ...additional, ...contrasts], routine);
const dev = dataset(devRU, ordinary);
function dot(a: ArrayLike<number>, b: ArrayLike<number>) {
  let sum = 0;
  for (let j = 0; j < a.length; j++) sum += a[j]! * b[j]!;
  return sum;
}

// Centring improves conditioning. Fold the mean into the exported intercept.
const size = 312;
const mean = Float64Array.from({ length: size }, (_, j) =>
  train.reduce((sum, row) => sum + row.vector[j]!, 0) / train.length);
const rows = train.map(({ vector, label }) => ({ x: vector.map((v, j) => v - mean[j]!), label }));
const w = new Float64Array(size);
let intercept = 0;
for (let step = 0; step < 400; step++) {
  const gradient = new Float64Array(size);
  let offset = 0;
  for (const { x, label } of rows) {
    const residual = label - 1 / (1 + Math.exp(-intercept - dot(x, w)));
    offset += residual;
    for (let j = 0; j < size; j++) gradient[j]! += x[j]! * residual;
  }
  for (let j = 0; j < size; j++) w[j]! += 0.12 * (gradient[j]! - 0.04 * w[j]!);
  intercept += 4 * offset / rows.length;
}

const weights = Array.from(w, v => +v.toFixed(6));
const bias = +(intercept - dot(mean, weights)).toFixed(6);
const scores = dev.map(({ label, vector }) => ({ label, value: dot(vector, weights) + bias }));
// Keep a tenth of a logit of headroom above the largest negative development
// score. Reject a tentative lexical hit only on strong negative evidence.
const high = Math.max(1.25, ...scores.filter(x => !x.label).map(x => Math.ceil(x.value * 10 + 1) / 10));
const low = -2;
if (![bias, low, high, ...weights].every(Number.isFinite)) throw new Error();
process.stdout.write(JSON.stringify({
  train: train.length, dev: dev.length, low, high,
  devPos: scores.filter(x => x.label).length,
  standaloneTP: scores.filter(x => x.label && x.value >= high).length,
  standaloneFP: scores.filter(x => !x.label && x.value >= high).length,
}) + '\n');
const lines = ['// Generated with node tools/rubert/train.ts', 'export const head = {',
  `  bias: ${bias}, low: ${low}, high: ${high},`, '  weights: ['];
for (let j = 0; j < size; j += 8) lines.push('    ' + weights.slice(j, j + 8).join(', ') + ',');
await writeFile('apps/extension/src/newmean/semantic/head.ts', [...lines, '  ],', '};', ''].join('\n'));
