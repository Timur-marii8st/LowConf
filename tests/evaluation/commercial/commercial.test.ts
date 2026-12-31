import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { commercial } from './index';

test('R05 v1 stays frozen and matches the reviewed split', () => {
  expect(Object.isFrozen(commercial) && commercial.every(Object.isFrozen)).toBe(true);
  const digest = createHash('sha256').update(JSON.stringify(commercial)).digest('hex');
  expect(digest === 'e7415356da0012ed91a99a384d556a0dcabfddbfad507fb488bbf999b78103f1').toBe(true);
});

test('messages are nonempty and unique after normalization', () => {
  const keys = commercial.map(({ text }) => text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase());
  expect(keys.includes('')).toBe(false);
  expect(new Set(keys).size).toBe(commercial.length);
});

test('each topic has one message per language and label', () => {
  const counts = new Map<string, number>();
  for (const { group, sensitive, text } of commercial) {
    const language = /\p{Script=Cyrillic}/u.test(text) ? 'ru' : 'en';
    const key = [group, sensitive, language].join('/');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  expect(new Set(commercial.map(({ group }) => group)).size).toBe(12);
  expect(counts.size).toBe(48);
  expect([...counts.values()].every((count) => count === 1)).toBe(true);
});
