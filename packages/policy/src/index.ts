import {
  MAX_TEXT_LENGTH,
  parsePolicy,
  type Action,
  type Decision,
  type FailureCode,
  type Finding,
  type FindingAction,
  type Kind,
  type Policy,
  type Severity,
} from '@lovconf/contracts';

export const DEFAULT_POLICY: Policy = Object.freeze({
  schemaVersion: 1,
  revision: 'default-v1',
  rules: Object.freeze({
    API_TOKEN: 'BLOCK',
    PRIVATE_KEY: 'BLOCK',
    PASSWORD: 'BLOCK',
    EMAIL: 'MASK',
    PHONE: 'MASK',
    INN: 'MASK',
    PASSPORT_RU: 'MASK',
    INTERNAL_HOST: 'WARN',
  }),
});

const priority: Readonly<Record<Action, number>> = {
  ALLOW: 0,
  WARN: 1,
  MASK: 2,
  BLOCK: 3,
};

function failed(failureCode: FailureCode): Decision {
  return { action: 'BLOCK', reason: 'CHECK_FAILED', failureCode, findingActions: [] };
}

function dataValue(input: object, key: PropertyKey): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(input, key);
  return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value')
    ? descriptor.value
    : undefined;
}

function isKind(kind: unknown, rules: Policy['rules']): kind is Kind {
  return typeof kind === 'string' && Object.hasOwn(rules, kind);
}

function isSeverity(severity: unknown): severity is Severity {
  return severity === 'LOW' || severity === 'MEDIUM' || severity === 'HIGH' || severity === 'CRITICAL';
}

export function decide(findings: readonly Finding[], policy: Policy): Decision {
  const parsed = parsePolicy(policy);
  if (!parsed.ok) return failed(parsed.code);
  const { rules } = parsed.value;

  try {
    if (!Array.isArray(findings)) return failed('DETECTOR_ERROR');

    const count: unknown = Object.getOwnPropertyDescriptor(findings, 'length')?.value;
    if (typeof count !== 'number' || Reflect.ownKeys(findings).length !== count + 1) {
      return failed('DETECTOR_ERROR');
    }

    let action: Action = 'ALLOW';
    const findingActions: FindingAction[] = [];

    for (let index = 0; index < count; index++) {
      const finding = dataValue(findings, index);
      if (finding === null || typeof finding !== 'object') return failed('DETECTOR_ERROR');

      // Take a snapshot of the DTO without invoking accessors or carrying extra fields.
      if (Reflect.ownKeys(finding).length !== 5) return failed('DETECTOR_ERROR');

      const kind = dataValue(finding, 'kind');
      const severity = dataValue(finding, 'severity');
      const ruleId = dataValue(finding, 'ruleId');
      if (!isKind(kind, rules) || !isSeverity(severity) || typeof ruleId !== 'string' || ruleId.length === 0) {
        return failed('DETECTOR_ERROR');
      }

      const start = dataValue(finding, 'start');
      const end = dataValue(finding, 'end');
      if (
        typeof start !== 'number' || typeof end !== 'number'
        || !Number.isInteger(start) || !Number.isInteger(end)
        || start < 0 || start >= end || end > MAX_TEXT_LENGTH
      ) {
        return failed('INVALID_SPAN');
      }

      const findingAction = rules[kind];
      findingActions.push({ finding: { kind, severity, start, end, ruleId }, action: findingAction });
      if (priority[findingAction] > priority[action]) action = findingAction;
    }

    return { action, reason: count === 0 ? 'NO_FINDINGS' : 'POLICY_RULE', findingActions };
  } catch {
    return failed('DETECTOR_ERROR');
  }
}
