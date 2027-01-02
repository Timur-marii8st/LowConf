import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { semanticRU } from './index';

it('keeps the blind Russian sample balanced and unique', () => {
  expect(semanticRU.length).toBe(120);
  for (const label of [true, false]) {
    expect(semanticRU.filter(({ sensitive }) => sensitive === label).length).toBe(60);
  }

  const normalized = semanticRU.map(({ text }) =>
    text.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' '),
  );
  expect(normalized.every((text) => /[а-яё]/u.test(text))).toBe(true);
  expect(new Set(normalized).size).toBe(120);
});

it('preserves the frozen U03 texts, labels and order', () => {
  const digest = createHash('sha256').update(JSON.stringify(semanticRU)).digest('hex');
  expect(digest).toBe('3f002c2c74184bf575eee573f2104c47a4c52ff8f499c3037e42077f9ced37ef');
});
