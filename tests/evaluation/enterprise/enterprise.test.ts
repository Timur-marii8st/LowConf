import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { enterprise, enterpriseVersion } from './index';

test('enterprise holdout has 40 messages per language and label', () => {
  expect(enterprise.length).toBe(160);
  for (const lang of ['ru', 'en'] as const) {
    for (const sensitive of [true, false]) {
      const count = enterprise.filter(row => row.lang === lang && row.sensitive === sensitive).length;
      expect(count).toBe(40);
    }
  }
});

test('enterprise messages are nonempty, distinct and within the input limit', () => {
  const keys = new Set(enterprise.map(({ text }) =>
    text.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' '),
  ));
  expect(keys.has('')).toBe(false);
  expect(keys.size).toBe(enterprise.length);
  expect(enterprise.every(row => row.text.length <= 32_768)).toBe(true);
});

test('enterprise-v1 matches its frozen UTF-8 JSON snapshot', () => {
  const digest = createHash('sha256').update(JSON.stringify(enterprise), 'utf8').digest('hex');
  expect(enterpriseVersion).toBe('enterprise-v1');
  expect(digest === '352fcb4918a2204acc6001e463f4b4484ae25d8bcb7b2ac1642cf8a3b3f08c79').toBe(true);
});
