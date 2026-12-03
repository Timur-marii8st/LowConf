import {
  MAX_TEXT_LENGTH,
  parsePolicy,
  type Assessment,
  type FailureCode,
  type Policy,
  type Result,
} from '@lovconf/contracts';
import { scan } from '@lovconf/detection';
import { decide } from '@lovconf/policy';
import { mask, type MaskSession } from '@lovconf/sanitizer';

function failedAssessment(failureCode: FailureCode, policyRevision: string): Assessment {
  return {
    findings: [],
    decision: { action: 'BLOCK', reason: 'CHECK_FAILED', failureCode, findingActions: [] },
    policyRevision,
  };
}

export function evaluate(text: string, policy: Policy): Assessment {
  let policyRevision = '';
  let failureCode: FailureCode = 'INVALID_POLICY';

  try {
    const parsedPolicy = parsePolicy(policy);
    if (!parsedPolicy.ok) return failedAssessment(parsedPolicy.code, policyRevision);
    policyRevision = parsedPolicy.value.revision;

    failureCode = 'DETECTOR_ERROR';
    if (typeof text !== 'string') return failedAssessment(failureCode, policyRevision);
    if (text.length > MAX_TEXT_LENGTH) return failedAssessment('INPUT_LIMIT', policyRevision);
    const scanned = scan(text);
    if (!scanned.ok) return failedAssessment(scanned.code, policyRevision);

    failureCode = 'INVALID_POLICY';
    const decision = decide(scanned.value, parsedPolicy.value);
    if (decision.reason === 'CHECK_FAILED') {
      return failedAssessment(decision.failureCode ?? failureCode, policyRevision);
    }
    return { findings: scanned.value, decision, policyRevision };
  } catch {
    return failedAssessment(failureCode, policyRevision);
  }
}

/** The gate clears its session on every failed preparation. */
export function prepareMask(
  text: string,
  policy: Policy,
  session: MaskSession,
): Result<{ text: string; assessment: Assessment }> {
  const { decision } = evaluate(text, policy);
  if (decision.action !== 'MASK') {
    return { ok: false, code: decision.failureCode ?? 'UNSAFE_MASK' };
  }

  try {
    const findings = decision.findingActions
      .filter(({ action }) => action === 'MASK')
      .map(({ finding }) => finding);
    const masked = mask(text, findings, session);
    if (!masked.ok) return masked;

    const assessment = evaluate(masked.value, policy);
    const { action, reason } = assessment.decision;
    if ((action === 'ALLOW' || action === 'WARN') && reason !== 'CHECK_FAILED') {
      return { ok: true, value: { text: masked.value, assessment } };
    }
    return { ok: false, code: 'UNSAFE_MASK' };
  } catch {
    return { ok: false, code: 'MASK_ERROR' };
  }
}
