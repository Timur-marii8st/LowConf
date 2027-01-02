import { trainEN, devEN } from '../business/data/en.ts';
import { hard } from './hard.ts';
import { train, calibration } from './data/index.ts';
import { trainRU, devRU } from '../business/data/ru.ts';
import { additional } from '../business/data/additional.ts';
import { routine } from '../business/data/context.ts';
import { ordinary } from '../business/data/ordinary.ts';
import { contrasts } from '../rubert/contrasts.ts';

export const challenging = hard.flatMap(([p, n]) => [
  { text: p, sensitive: true }, { text: n, sensitive: false },
]);

export const normalize = (s: string) => s.normalize('NFC').toLowerCase().replaceAll('ё', 'е')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// No row seen by a base model may be used for training or calibration of
// the stack. The trainer deliberately doesn't import evaluation fixtures.
export function validateData() {
  const prior = new Set([...trainRU, ...devRU, ...trainEN, ...devEN, ...additional, ...routine, ...ordinary, ...contrasts].flat().map(normalize));
  const training = new Set(train.map(row => row.family));
  if (calibration.some(row => training.has(row.family))) throw new Error('Split overlap');
  const seen = new Set<string>();
  for (const { text } of [...train, ...challenging, ...calibration]) {
    const key = normalize(text);
    if (!key || seen.has(key) || prior.has(key)) throw new Error('Repeated example');
    seen.add(key);
  }
  return seen;
}
