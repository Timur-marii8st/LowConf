import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { calibration, train } from './index.ts';

test('synthetic stack datasets have reproducible contents and order', () => {
  const digest = (rows: typeof train) => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  assert.equal(digest(train), '835e4254f47eba106df7ed9efa46f45a10c477c60b055a95384713308fa4c83d');
  assert.equal(digest(calibration), 'eeaab3602ddfa0000c89be2db474369f4b771dbd02676cd79df6e7d9dbb7d693');
});

test('each family is paired, balanced and assigned to one split', () => {
  const seen = new Set<string>();
  for (const [rows, count, families] of [[train, 3200, 80], [calibration, 320, 27]] as const) {
    assert.equal(rows.length, count);
    const groups = new Set<string>();
    for (let i = 0; i < count; i += 2) {
      const positive = rows[i]!;
      const negative = rows[i + 1]!;
      assert.ok(positive.sensitive && !negative.sensitive);
      assert.ok(positive.family === negative.family && !seen.has(negative.family));
      groups.add(positive.family);
    }
    assert.equal(groups.size, families);
    for (const group of groups) seen.add(group);
  }
});

test('texts are complete, bounded and unique across both splits after normalization', () => {
  const seen = new Set<string>();
  for (const row of [...train, ...calibration]) {
    const { text } = row;
    assert.ok(text.length >= 15 && text.length <= 200);
    assert.ok(text.trim() === text && !/[\n\r@[\]|]|\s{2}/u.test(text));
    const key = text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]/gu, '');
    assert.ok(!seen.has(key));
    seen.add(key);
  }
});
