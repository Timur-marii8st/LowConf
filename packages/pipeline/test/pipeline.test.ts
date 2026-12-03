import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_TEXT_LENGTH, type Action, type Policy } from '@lovconf/contracts';
import * as detection from '@lovconf/detection';
import * as policyEngine from '@lovconf/policy';
import * as sanitizer from '@lovconf/sanitizer';
import { evaluate, prepareMask } from '../src/index';

const { DEFAULT_POLICY } = policyEngine;
const email = 'qa@example.test';
const host = 'dev.example.internal';
const syntheticError = 'synthetic exception details';

function withRules(rules: Partial<Policy['rules']>): Policy {
  return { ...DEFAULT_POLICY, revision: 'test-v1', rules: { ...DEFAULT_POLICY.rules, ...rules } };
}

afterEach(() => vi.restoreAllMocks());

describe('evaluate', () => {
  it('accepts empty input and input at the UTF-16 limit', () => {
    for (const text of ['', '🙂'.repeat(MAX_TEXT_LENGTH / 2)]) {
      expect(evaluate(text, DEFAULT_POLICY)).toEqual({
        findings: [],
        decision: { action: 'ALLOW', reason: 'NO_FINDINGS', findingActions: [] },
        policyRevision: DEFAULT_POLICY.revision,
      });
    }
  });

  it.each<[Action, Action, Action]>([
    ['MASK', 'BLOCK', 'BLOCK'],
    ['MASK', 'WARN', 'MASK'],
    ['ALLOW', 'WARN', 'WARN'],
    ['ALLOW', 'ALLOW', 'ALLOW'],
  ])('combines EMAIL %s and INTERNAL_HOST %s as %s', (emailAction, hostAction, expected) => {
    const text = `🙂 ${email} ${host}`;
    const assessment = evaluate(text, withRules({ EMAIL: emailAction, INTERNAL_HOST: hostAction }));

    expect(assessment.policyRevision).toBe('test-v1');
    expect(assessment.findings).toMatchObject([
      { kind: 'EMAIL', start: 3, end: 3 + email.length },
      { kind: 'INTERNAL_HOST', start: 4 + email.length, end: text.length },
    ]);
    expect(assessment.decision).toEqual({
      action: expected,
      reason: 'POLICY_RULE',
      findingActions: [
        { finding: assessment.findings[0], action: emailAction },
        { finding: assessment.findings[1], action: hostAction },
      ],
    });
  });

  it('blocks invalid policy before scanning and discards its unvalidated revision', () => {
    const scan = vi.spyOn(detection, 'scan');
    const invalid = { ...DEFAULT_POLICY, revision: syntheticError };

    expect(evaluate(email, invalid)).toEqual({
      findings: [],
      decision: {
        action: 'BLOCK', reason: 'CHECK_FAILED', failureCode: 'INVALID_POLICY', findingActions: [],
      },
      policyRevision: '',
    });
    expect(scan).not.toHaveBeenCalled();
  });

  it('blocks oversized input before scanning without truncating it', () => {
    const scan = vi.spyOn(detection, 'scan');
    const text = `${'🙂'.repeat(MAX_TEXT_LENGTH / 2)}!`;

    expect(evaluate(text, DEFAULT_POLICY)).toEqual({
      findings: [],
      decision: {
        action: 'BLOCK', reason: 'CHECK_FAILED', failureCode: 'INPUT_LIMIT', findingActions: [],
      },
      policyRevision: DEFAULT_POLICY.revision,
    });
    expect(scan).not.toHaveBeenCalled();
  });

  it('blocks detector failure and discards thrown error details', () => {
    vi.spyOn(detection, 'scan')
      .mockReturnValueOnce({ ok: false, code: 'INVALID_SPAN' })
      .mockImplementationOnce(() => { throw new Error(syntheticError); });

    for (const failureCode of ['INVALID_SPAN', 'DETECTOR_ERROR']) {
      expect(evaluate(email, DEFAULT_POLICY)).toEqual({
        findings: [],
        decision: {
          action: 'BLOCK', reason: 'CHECK_FAILED', failureCode, findingActions: [],
        },
        policyRevision: DEFAULT_POLICY.revision,
      });
    }
  });

  it('blocks when the decision step throws without returning partial findings', () => {
    vi.spyOn(policyEngine, 'decide').mockImplementationOnce(() => {
      throw new Error(syntheticError);
    });

    expect(evaluate(email, DEFAULT_POLICY)).toEqual({
      findings: [],
      decision: {
        action: 'BLOCK', reason: 'CHECK_FAILED', failureCode: 'INVALID_POLICY', findingActions: [],
      },
      policyRevision: DEFAULT_POLICY.revision,
    });
  });

  it('discards findings when the decision step reports a check failure', () => {
    vi.spyOn(policyEngine, 'decide').mockReturnValueOnce({
      action: 'BLOCK', reason: 'CHECK_FAILED', failureCode: 'INVALID_SPAN', findingActions: [],
    });

    expect(evaluate(email, DEFAULT_POLICY)).toEqual({
      findings: [],
      decision: {
        action: 'BLOCK', reason: 'CHECK_FAILED', failureCode: 'INVALID_SPAN', findingActions: [],
      },
      policyRevision: DEFAULT_POLICY.revision,
    });
  });
});

describe('prepareMask', () => {
  it('replaces only MASK findings and returns an assessment of the updated text with residual WARN', () => {
    const text = `🙂 ${email} ${host}`;
    const scan = vi.spyOn(detection, 'scan');
    const result = prepareMask(text, DEFAULT_POLICY, sanitizer.createMaskSession());
    const maskedText = `🙂 [EMAIL_1] ${host}`;

    expect(scan.mock.calls).toEqual([[text], [maskedText]]);
    expect(result).toMatchObject({
      ok: true,
      value: {
        text: maskedText,
        assessment: {
          policyRevision: DEFAULT_POLICY.revision,
          findings: [{ kind: 'INTERNAL_HOST', start: maskedText.indexOf(host), end: maskedText.length }],
          decision: { action: 'WARN', reason: 'POLICY_RULE' },
        },
      },
    });
    expect(evaluate(text, DEFAULT_POLICY).decision.action).toBe('MASK');
    expect(evaluate(maskedText, DEFAULT_POLICY).decision.action).toBe('WARN');
  });

  it('uses the current policy and refuses to mask when its overall action is BLOCK', () => {
    const text = `${email} ${host}`;
    const mask = vi.spyOn(sanitizer, 'mask');
    const session = sanitizer.createMaskSession();

    expect(evaluate(text, DEFAULT_POLICY).decision.action).toBe('MASK');
    expect(prepareMask(text, withRules({ INTERNAL_HOST: 'BLOCK' }), session)).toEqual({
      ok: false, code: 'UNSAFE_MASK',
    });
    expect(mask).not.toHaveBeenCalled();
  });

  it('propagates an initial check failure without invoking the sanitizer', () => {
    const mask = vi.spyOn(sanitizer, 'mask');
    const session = sanitizer.createMaskSession();
    const invalid = { ...DEFAULT_POLICY, revision: syntheticError };

    expect(prepareMask(email, invalid, session)).toEqual({ ok: false, code: 'INVALID_POLICY' });
    expect(mask).not.toHaveBeenCalled();
  });

  it('propagates a real sanitizer conflict with a previously allocated alias', () => {
    const session = sanitizer.createMaskSession();
    expect(prepareMask(email, DEFAULT_POLICY, session)).toMatchObject({
      ok: true,
      value: { text: '[EMAIL_1]', assessment: { decision: { action: 'ALLOW' } } },
    });
    expect(prepareMask(`${email} [EMAIL_1]`, DEFAULT_POLICY, session)).toEqual({
      ok: false, code: 'MASK_ERROR',
    });
  });

  it('returns a safe failure code when the sanitizer throws', () => {
    vi.spyOn(sanitizer, 'mask').mockImplementationOnce(() => {
      throw new Error(syntheticError);
    });

    expect(prepareMask(email, DEFAULT_POLICY, sanitizer.createMaskSession())).toEqual({
      ok: false, code: 'MASK_ERROR',
    });
  });

  it.each(['MASK', 'BLOCK'] as const)('rejects residual %s found on the second scan', (action) => {
    const text = `${email} ${host}`;
    const policy = withRules({ INTERNAL_HOST: action });
    const initial = detection.scan(email);
    if (!initial.ok) throw new Error('Expected the fixture email to be detected');
    const scan = vi.spyOn(detection, 'scan').mockReturnValueOnce(initial);

    expect(prepareMask(text, policy, sanitizer.createMaskSession())).toEqual({
      ok: false, code: 'UNSAFE_MASK',
    });
    expect(scan.mock.calls).toEqual([[text], [`[EMAIL_1] ${host}`]]);
  });

  it('rejects a masked result over the text limit and leaves session cleanup to the caller', () => {
    const session = sanitizer.createMaskSession();
    const shortEmail = 'a@b.test';
    const text = `${' '.repeat(MAX_TEXT_LENGTH - shortEmail.length)}${shortEmail}`;

    expect(evaluate(text, DEFAULT_POLICY).decision.action).toBe('MASK');
    expect(prepareMask(text, DEFAULT_POLICY, session)).toEqual({ ok: false, code: 'UNSAFE_MASK' });
    expect(prepareMask(email, DEFAULT_POLICY, session)).toMatchObject({
      ok: true, value: { text: '[EMAIL_2]' },
    });
    session.clear();
    expect(prepareMask(email, DEFAULT_POLICY, session)).toMatchObject({
      ok: true, value: { text: '[EMAIL_1]' },
    });
  });
});
