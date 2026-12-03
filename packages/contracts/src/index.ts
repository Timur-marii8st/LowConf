// Zod Mini validates without compiling schemas, as required by the MV3 CSP.
import * as z from 'zod/mini';

const kindSchema = z.enum([
  'API_TOKEN',
  'PRIVATE_KEY',
  'PASSWORD',
  'EMAIL',
  'PHONE',
  'INN',
  'PASSPORT_RU',
  'INTERNAL_HOST',
]);
const actionSchema = z.enum(['ALLOW', 'WARN', 'MASK', 'BLOCK']);
const providerSchema = z.enum(['chatgpt', 'claude']);

export type Kind = z.infer<typeof kindSchema>;
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type Action = z.infer<typeof actionSchema>;
export type FailureCode =
  | 'INPUT_LIMIT'
  | 'INVALID_SPAN'
  | 'INVALID_POLICY'
  | 'DETECTOR_ERROR'
  | 'MASK_ERROR'
  | 'UNSAFE_MASK'
  | 'STALE'
  | 'ADAPTER_UNAVAILABLE'
  | 'COMMIT_FAILED';
export type Result<T> = { ok: true; value: T } | { ok: false; code: FailureCode };

export interface Finding {
  readonly kind: Kind;
  readonly severity: Severity;
  // Half-open offsets in UTF-16 code units, aligned to code point boundaries.
  readonly start: number;
  readonly end: number;
  readonly ruleId: string;
}

export interface Policy {
  readonly schemaVersion: 1;
  readonly revision: string;
  readonly rules: Readonly<Record<Kind, Action>>;
}

export interface FindingAction {
  readonly finding: Finding;
  readonly action: Action;
}

export interface Decision {
  readonly action: Action;
  readonly reason: 'NO_FINDINGS' | 'POLICY_RULE' | 'CHECK_FAILED';
  readonly failureCode?: FailureCode;
  readonly findingActions: readonly FindingAction[];
}

export interface Assessment {
  readonly findings: readonly Finding[];
  readonly decision: Decision;
  readonly policyRevision: string;
}

export type ProviderId = z.infer<typeof providerSchema>;

export const MAX_TEXT_LENGTH = 32_768;

const policySchema = z.strictObject({
  schemaVersion: z.literal(1),
  revision: z.string().check(z.regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/)),
  rules: z.record(kindSchema, actionSchema),
});
const policyFields = Object.keys(policySchema.shape);

function isOwnEnumerableDataField(input: object, key: PropertyKey): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(input, key);
  return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
}

// Zod validates field values and enumerable string keys. Check own fields too
// so inherited values, symbols, and accessors cannot pass as simple data.
function hasOwnDataFields(input: unknown, fields: readonly string[]): input is Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Reflect.ownKeys(input).length !== fields.length) {
    return false;
  }
  return fields.every((field) => isOwnEnumerableDataField(input, field));
}

export function parsePolicy(input: unknown): Result<Policy> {
  try {
    if (hasOwnDataFields(input, policyFields) && hasOwnDataFields(input.rules, kindSchema.options)) {
      const parsed = policySchema.safeParse(input);
      if (parsed.success) return { ok: true, value: parsed.data };
    }
  } catch {
    // Unknown JS values can throw during property access.
  }
  return { ok: false, code: 'INVALID_POLICY' };
}

const auditOutcomeSchema = z.enum([
  'ALLOWED',
  'WARN_CONFIRMED',
  'MASK_APPLIED',
  'BLOCKED',
  'CANCELLED',
  'CHECK_FAILED',
  'DISPATCH_FAILED',
]);

export type AuditOutcome = z.infer<typeof auditOutcomeSchema>;

export interface AuditEvent {
  readonly provider: ProviderId;
  readonly outcome: AuditOutcome;
  readonly categories: readonly Kind[];
}

const auditEventSchema = z.strictObject({
  provider: providerSchema,
  outcome: auditOutcomeSchema,
  categories: z.array(kindSchema),
});
const auditEventFields = Object.keys(auditEventSchema.shape);

function hasOnlyArrayElements(input: unknown): boolean {
  if (!Array.isArray(input)) return false;
  const length = input.length;
  // The array has one own key for length and one own data field per index.
  if (Reflect.ownKeys(input).length !== length + 1) return false;
  for (let index = 0; index < length; index++) {
    if (!isOwnEnumerableDataField(input, index)) return false;
  }
  return true;
}

export function parseAuditEvent(input: unknown): AuditEvent | undefined {
  try {
    if (hasOwnDataFields(input, auditEventFields) && hasOnlyArrayElements(input.categories)) {
      const parsed = auditEventSchema.safeParse(input);
      if (parsed.success) return parsed.data;
    }
  } catch {
    // Unknown JS values can throw during property access.
  }
  return undefined;
}
