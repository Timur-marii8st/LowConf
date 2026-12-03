import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import type { Finding, Kind, Severity } from '@lovconf/contracts';
import { describe, expect, it } from 'vitest';
import { createMaskSession, mask } from '../src/index';

function finding(start: number, end: number, kind: Kind = 'EMAIL', severity: Severity = 'MEDIUM'): Finding {
  return { start, end, kind, severity, ruleId: 'synthetic.rule' };
}

describe('mask', () => {
  it('preserves empty input and every UTF-16 code unit outside the selected spans', () => {
    const session = createMaskSession();
    const prefix = 'Ёж 🤖 e\u0301\r\n';
    const suffix = '\t𐍈 \u0000';
    const selected = 'синт🤖';
    const source = prefix + selected + suffix;

    expect(mask('', [], session)).toEqual({ ok: true, value: '' });
    expect(mask(source, [], session)).toEqual({ ok: true, value: source });
    expect(mask(source, [finding(prefix.length, prefix.length + selected.length)], session))
      .toEqual({ ok: true, value: prefix + '[EMAIL_1]' + suffix });
  });

  it('reuses aliases for exact strings and counts each kind separately', () => {
    const session = createMaskSession();
    const source = 'x\u0301|x\u0301|é|e\u0301|x\u0301';
    const findings = [finding(11, 13, 'PHONE'), finding(8, 10), finding(6, 7), finding(3, 5), finding(0, 2)];

    expect(mask(source, findings, session))
      .toEqual({ ok: true, value: '[EMAIL_1]|[EMAIL_1]|[EMAIL_2]|[EMAIL_3]|[PHONE_1]' });
    expect(mask('x\u0301', [finding(0, 2)], session)).toEqual({ ok: true, value: '[EMAIL_1]' });
  });

  it('merges transitive overlaps in any input order and keeps adjacent spans separate', () => {
    const findings = [
      finding(8, 11, 'EMAIL', 'HIGH'),
      finding(11, 13, 'PHONE', 'LOW'),
      finding(5, 9, 'PASSWORD', 'HIGH'),
      finding(2, 6, 'API_TOKEN', 'LOW'),
      finding(2, 6, 'API_TOKEN', 'LOW'),
    ];
    const session = createMaskSession();
    const expected = { ok: true, value: 'L|[EMAIL_1][PHONE_1]|R' };

    expect(mask('L|abcdefghijk|R', findings, session)).toEqual(expected);
    expect(mask('L|abcdefghijk|R', findings.toReversed(), createMaskSession())).toEqual(expected);
    expect(mask('abcdefghi', [finding(0, 9)], session)).toEqual({ ok: true, value: '[EMAIL_1]' });
    expect(mask('ghi', [finding(0, 3)], session)).toEqual({ ok: true, value: '[EMAIL_2]' });
  });

  it.each([
    [-1, 1], [1, 1], [3, 1], [1, 5], [0.5, 1], [0, 1.5], [NaN, 1], [0, Infinity],
    [2, 3], [1, 2],
  ])('rejects invalid UTF-16 offsets %s..%s before allocating aliases', (start, end) => {
    const session = createMaskSession();
    expect(mask('a🤖b', [finding(0, 1), finding(start, end)], session))
      .toEqual({ ok: false, code: 'INVALID_SPAN' });
    expect(mask('b', [finding(0, 1)], session)).toEqual({ ok: true, value: '[EMAIL_1]' });
  });

  it('rejects unpaired surrogates even outside a selected span', () => {
    const session = createMaskSession();
    for (const source of ['x\uD800y', 'x\uDC00y', 'x\uDC00\uD800y']) {
      expect(mask(source, [finding(0, 1)], session)).toEqual({ ok: false, code: 'INVALID_SPAN' });
    }
  });

  it('rejects an unknown kind without using it in an alias', () => {
    const session = createMaskSession();
    const invalid = { ...finding(0, 1), kind: 'SYNTHETIC' as Kind };
    expect(mask('x', [invalid], session)).toEqual({ ok: false, code: 'MASK_ERROR' });
    expect(mask('x', [finding(0, 1)], session)).toEqual({ ok: true, value: '[EMAIL_1]' });
  });

  it('applies the core input limit in UTF-16 code units', () => {
    const session = createMaskSession();
    const boundary = '🤖'.repeat(MAX_TEXT_LENGTH / 2);
    expect(mask(boundary, [], session)).toEqual({ ok: true, value: boundary });
    expect(mask(boundary + 'x', [finding(0, 2)], session)).toEqual({ ok: false, code: 'INPUT_LIMIT' });
    expect(mask('y', [finding(0, 1)], session)).toEqual({ ok: true, value: '[EMAIL_1]' });
  });

  it('rejects collisions outside or partially inside the corresponding range', () => {
    const alias = '[EMAIL_1]';
    const failure = { ok: false, code: 'MASK_ERROR' };

    expect(mask(`x ${alias}`, [finding(0, 1)], createMaskSession())).toEqual(failure);
    expect(mask(`${alias} x`, [finding(10, 11)], createMaskSession())).toEqual(failure);
    expect(mask(alias, [finding(1, alias.length)], createMaskSession())).toEqual(failure);
    expect(mask(alias, [finding(0, alias.length - 1)], createMaskSession())).toEqual(failure);
    expect(mask(`x ${alias}`, [finding(0, 1), finding(2, 2 + alias.length, 'PHONE')], createMaskSession()))
      .toEqual(failure);
    expect(mask(`${alias} ${alias}`, [finding(0, alias.length)], createMaskSession())).toEqual(failure);
    expect(mask(`(${alias})`, [finding(0, alias.length + 2)], createMaskSession()))
      .toEqual({ ok: true, value: alias });
  });

  it('rolls back a late collision and preserves prior assignments', () => {
    const session = createMaskSession();
    expect(mask('first', [finding(0, 5)], session)).toEqual({ ok: true, value: '[EMAIL_1]' });
    expect(mask('second third [EMAIL_3]', [finding(0, 6), finding(7, 12)], session))
      .toEqual({ ok: false, code: 'MASK_ERROR' });
    expect(mask('first [EMAIL_1]', [finding(0, 5)], session)).toEqual({ ok: false, code: 'MASK_ERROR' });
    expect(mask('first', [finding(0, 5)], session)).toEqual({ ok: true, value: '[EMAIL_1]' });
    expect(mask('third', [finding(0, 5)], session)).toEqual({ ok: true, value: '[EMAIL_2]' });
    expect(mask('second', [finding(0, 6)], session)).toEqual({ ok: true, value: '[EMAIL_3]' });
  });

  it('enforces a shared limit across kinds and rolls back an oversized allocation', () => {
    const session = createMaskSession();
    const values = Array.from({ length: 255 }, (_, index) => `v${String(index).padStart(3, '0')}`);
    const spans = values.map((value, index) => finding(index * 5, index * 5 + value.length));

    expect(mask(values.join('\n'), spans, session))
      .toEqual({ ok: true, value: values.map((_, index) => `[EMAIL_${index + 1}]`).join('\n') });
    expect(mask('p1 p2', [finding(0, 2, 'PHONE'), finding(3, 5, 'PHONE')], session))
      .toEqual({ ok: false, code: 'MASK_ERROR' });
    expect(mask('p3', [finding(0, 2, 'PHONE')], session)).toEqual({ ok: true, value: '[PHONE_1]' });
    expect(mask('p1', [finding(0, 2, 'PHONE')], session)).toEqual({ ok: false, code: 'MASK_ERROR' });
    expect(mask('v254', [finding(0, 4)], session)).toEqual({ ok: true, value: '[EMAIL_255]' });
  });
});

describe('MaskSession', () => {
  it('exposes only clear, isolates sessions, and clears counters and aliases idempotently', () => {
    const first = createMaskSession();
    const second = createMaskSession();

    expect(mask('a b c', [finding(0, 1), finding(2, 3), finding(4, 5, 'PHONE')], first))
      .toEqual({ ok: true, value: '[EMAIL_1] [EMAIL_2] [PHONE_1]' });
    expect(mask('b', [finding(0, 1)], second)).toEqual({ ok: true, value: '[EMAIL_1]' });
    expect(Reflect.ownKeys(first)).toEqual(['clear']);
    expect(JSON.stringify(first)).toBe('{}');

    first.clear();
    first.clear();

    expect(mask('b c', [finding(0, 1), finding(2, 3, 'PHONE')], first))
      .toEqual({ ok: true, value: '[EMAIL_1] [PHONE_1]' });
    expect(mask('a', [finding(0, 1)], second)).toEqual({ ok: true, value: '[EMAIL_2]' });
  });

  it('rejects a session-shaped object without private state', () => {
    expect(mask('x', [finding(0, 1)], { clear() {} })).toEqual({ ok: false, code: 'MASK_ERROR' });
  });
});
