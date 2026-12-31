import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { holdout } from './index.ts';

test('Q01 v1 has distinct nonempty messages', () => {
  const keys = holdout.map(({ text }) => text.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' '));
  expect(keys.includes('')).toBe(false);
  expect(new Set(keys).size).toBe(80);
});

test('Q01 v1 balances labels and languages within the declared groups', () => {
  expect(holdout.length).toBe(80);
  const negative = ['code', 'operations', 'work', 'public', 'templates'];
  const positive = [
    'name', 'address', 'contact', 'document', 'finance', 'login', 'key',
    'internal_url', 'private_url', 'organization',
  ];
  for (const group of [...negative, ...positive]) {
    const sensitive = positive.includes(group);
    const rows = holdout.filter((row) => row.group === group && row.sensitive === sensitive);
    expect(rows.length, group).toBe(sensitive ? 4 : 8);
    expect(rows.every(({ text }, i) => /\p{Script=Cyrillic}/u.test(text) === (i % 2 === 0)), group).toBe(true);
  }
});

test('Q01 v1 preserves frozen rows, labels and order', () => {
  expect(Object.isFrozen(holdout) && holdout.every(Object.isFrozen)).toBe(true);
  const hash = createHash('sha256').update(JSON.stringify(holdout)).digest('hex');
  expect(hash === 'e74ff2bd4bb07a3b5a7cec8ff84f8b348c3f592f055e377ac1ec4227e973b2cd').toBe(true);
});
