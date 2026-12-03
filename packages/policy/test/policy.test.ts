import { MAX_TEXT_LENGTH, parsePolicy, type Action, type Finding, type Kind, type Policy } from '@lovconf/contracts';
import { describe, expect, it, vi } from 'vitest';

import { decide, DEFAULT_POLICY } from '../src/index';

const expectedDefaultRules = {
  API_TOKEN: 'BLOCK',
  PRIVATE_KEY: 'BLOCK',
  PASSWORD: 'BLOCK',
  EMAIL: 'MASK',
  PHONE: 'MASK',
  INN: 'MASK',
  PASSPORT_RU: 'MASK',
  INTERNAL_HOST: 'WARN',
} as const satisfies Policy['rules'];

const kinds = Object.keys(expectedDefaultRules) as Kind[];
const actions = ['ALLOW', 'WARN', 'MASK', 'BLOCK'] as const satisfies readonly Action[];

function finding(kind: Kind, start = 0): Finding {
  return { kind, severity: 'CRITICAL', start, end: start + 1, ruleId: 'test.synthetic' };
}

describe('DEFAULT_POLICY', () => {
  it('is valid and applies the C3 rules to every kind', () => {
    expect(parsePolicy(DEFAULT_POLICY).ok).toBe(true);
    expect(DEFAULT_POLICY.rules).toStrictEqual(expectedDefaultRules);

    for (const kind of kinds) {
      const input = finding(kind);
      const action = expectedDefaultRules[kind];
      expect(decide([input], DEFAULT_POLICY)).toStrictEqual({
        action,
        reason: 'POLICY_RULE',
        findingActions: [{ finding: input, action }],
      });
    }
  });
});

describe('decide', () => {
  it('allows an empty list under a valid policy', () => {
    expect(decide([], DEFAULT_POLICY)).toStrictEqual({
      action: 'ALLOW',
      reason: 'NO_FINDINGS',
      findingActions: [],
    });
  });

  it.each(actions)('applies an explicit %s regardless of severity', (action) => {
    for (const kind of kinds) {
      const policy = { ...DEFAULT_POLICY, rules: { ...DEFAULT_POLICY.rules, [kind]: action } };
      const input = finding(kind);
      expect(decide([input], policy)).toStrictEqual({
        action,
        reason: 'POLICY_RULE',
        findingActions: [{ finding: input, action }],
      });
    }
  });

  it('keeps input order and scores each finding when BLOCK, MASK and WARN are mixed', () => {
    const policy = Object.freeze({
      ...DEFAULT_POLICY,
      rules: Object.freeze({ ...DEFAULT_POLICY.rules, PHONE: 'ALLOW' as const }),
    });
    const findings = Object.freeze([
      Object.freeze(finding('INTERNAL_HOST', 7)),
      Object.freeze(finding('PHONE')),
      Object.freeze(finding('EMAIL')),
      Object.freeze(finding('PASSWORD', 3)),
    ]);

    const decision = decide(findings, policy);
    expect(decision).toStrictEqual({
      action: 'BLOCK',
      reason: 'POLICY_RULE',
      findingActions: [
        { finding: findings[0], action: 'WARN' },
        { finding: findings[1], action: 'ALLOW' },
        { finding: findings[2], action: 'MASK' },
        { finding: findings[3], action: 'BLOCK' },
      ],
    });
    expect(decide(findings, policy)).toStrictEqual(decision);
  });

  it('uses the highest action even when a lower action comes later', () => {
    const warn = finding('INTERNAL_HOST');
    const mask = finding('EMAIL');
    expect(decide([mask, warn], DEFAULT_POLICY).action).toBe('MASK');
    expect(decide([warn, mask], DEFAULT_POLICY).action).toBe('MASK');
  });

  it.each([
    null,
    { ...DEFAULT_POLICY, revision: '' },
    { ...DEFAULT_POLICY, rules: {} },
    { ...DEFAULT_POLICY, rules: { ...DEFAULT_POLICY.rules, EMAIL: 'UNKNOWN' } },
    { ...DEFAULT_POLICY, rules: { ...DEFAULT_POLICY.rules, UNKNOWN: 'ALLOW' } },
  ])('blocks invalid policy with or without findings', (policy) => {
    for (const findings of [[], [finding('EMAIL')]]) {
      expect(decide(findings, policy as Policy)).toStrictEqual({
        action: 'BLOCK',
        reason: 'CHECK_FAILED',
        failureCode: 'INVALID_POLICY',
        findingActions: [],
      });
    }
  });

  it.each(['UNKNOWN', '__proto__', 'constructor'])('blocks unknown kind %s with no partial result', (kind) => {
    const valid = finding('EMAIL');
    const invalid = { ...valid, kind } as Finding;
    expect(decide([valid, invalid], DEFAULT_POLICY)).toStrictEqual({
      action: 'BLOCK',
      reason: 'CHECK_FAILED',
      failureCode: 'DETECTOR_ERROR',
      findingActions: [],
    });
  });

  it.each([
    { start: -1, end: 1 },
    { start: 1, end: 1 },
    { start: 0.5, end: 1 },
    { start: 0, end: MAX_TEXT_LENGTH + 1 },
    { start: 0, end: Number.POSITIVE_INFINITY },
  ])('blocks malformed spans', (offsets) => {
    const invalid = { ...finding('INTERNAL_HOST'), ...offsets };
    expect(decide([invalid], DEFAULT_POLICY)).toStrictEqual({
      action: 'BLOCK',
      reason: 'CHECK_FAILED',
      failureCode: 'INVALID_SPAN',
      findingActions: [],
    });
  });

  it('accepts a span ending at the maximum supported offset', () => {
    expect(decide([finding('EMAIL', MAX_TEXT_LENGTH - 1)], DEFAULT_POLICY).action).toBe('MASK');
  });

  it.each([
    { name: 'null', input: null },
    { name: 'array-like object', input: { length: 0 } },
    { name: 'undefined entry', input: [undefined] },
    { name: 'null entry', input: [null] },
    { name: 'sparse array', input: new Array<Finding>(1) },
    { name: 'unknown severity', input: [{ ...finding('EMAIL'), severity: 'UNKNOWN' }] },
    { name: 'empty rule ID', input: [{ ...finding('EMAIL'), ruleId: '' }] },
    { name: 'unexpected field', input: [{ ...finding('EMAIL'), raw: 'synthetic' }] },
  ])(
    'blocks malformed findings with $name',
    ({ input }) => {
      expect(decide(input as readonly Finding[], DEFAULT_POLICY)).toStrictEqual({
        action: 'BLOCK',
        reason: 'CHECK_FAILED',
        failureCode: 'DETECTOR_ERROR',
        findingActions: [],
      });
    },
  );

  it('does not invoke finding accessors', () => {
    const getter = vi.fn(() => 'EMAIL');
    const input = Object.defineProperty({ ...finding('EMAIL') }, 'kind', { get: getter });
    expect(decide([input], DEFAULT_POLICY).reason).toBe('CHECK_FAILED');
    expect(getter).not.toHaveBeenCalled();
  });

  it('blocks if findings cannot be inspected', () => {
    const { proxy, revoke } = Proxy.revocable([finding('EMAIL')], {});
    revoke();
    expect(decide(proxy, DEFAULT_POLICY)).toStrictEqual({
      action: 'BLOCK',
      reason: 'CHECK_FAILED',
      failureCode: 'DETECTOR_ERROR',
      findingActions: [],
    });
  });
});
