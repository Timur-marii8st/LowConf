import { describe, expect, it } from 'vitest';
import { MAX_TEXT_LENGTH, parseAuditEvent, parsePolicy } from '../src/index';
import type { AuditEvent, Policy } from '../src/index';

const policy = {
  schemaVersion: 1,
  revision: 'test-1.0_dev',
  rules: {
    API_TOKEN: 'BLOCK',
    PRIVATE_KEY: 'BLOCK',
    PASSWORD: 'BLOCK',
    EMAIL: 'MASK',
    PHONE: 'MASK',
    INN: 'MASK',
    PASSPORT_RU: 'WARN',
    INTERNAL_HOST: 'ALLOW',
  },
} as const satisfies Policy;

describe('parsePolicy', () => {
  it('accepts a complete policy and returns copies of its data', () => {
    const result = parsePolicy(policy);
    expect(result).toEqual({ ok: true, value: policy });
    if (result.ok) {
      expect(result.value).not.toBe(policy);
      expect(result.value.rules).not.toBe(policy.rules);
    }
  });

  it('uses the maximum input length specified in UTF-16 code units', () => {
    expect(MAX_TEXT_LENGTH).toBe(32_768);
  });

  it.each(Object.keys(policy.rules))('requires the rule for %s', (missingKind) => {
    const rules = Object.fromEntries(Object.entries(policy.rules).filter(([kind]) => kind !== missingKind));
    expect(parsePolicy({ ...policy, rules })).toEqual({ ok: false, code: 'INVALID_POLICY' });
  });

  it.each([
    null,
    { rules: policy.rules, revision: policy.revision },
    { schemaVersion: policy.schemaVersion, rules: policy.rules },
    { schemaVersion: policy.schemaVersion, revision: policy.revision },
    { ...policy, schemaVersion: 2 },
    { ...policy, schemaVersion: '1' },
    { ...policy, rules: { ...policy.rules, EMAIL: 'mask' } },
    { ...policy, rules: { ...policy.rules, EMAIL: 'REDACT' } },
    { ...policy, rules: { ...policy.rules, EXTRA_KIND: 'ALLOW' } },
    { ...policy, unknown: 'synthetic-only' },
  ])('returns a fixed failure for malformed input %#', (input) => {
    expect(parsePolicy(input)).toEqual({ ok: false, code: 'INVALID_POLICY' });
  });

  it.each(['a', '1._-', 'a'.repeat(64)])('accepts valid revision %s', (revision) => {
    expect(parsePolicy({ ...policy, revision }).ok).toBe(true);
  });

  it.each(['', '_test', 'test 1', 'test/1', 'test\n', 'тест', 'a'.repeat(65), 1])(
    'rejects malformed revision %#',
    (revision) => {
      expect(parsePolicy({ ...policy, revision })).toEqual({ ok: false, code: 'INVALID_POLICY' });
    },
  );

  it('rejects inherited rules and non-enumerable or symbol fields', () => {
    expect(parsePolicy({ ...policy, rules: Object.create(policy.rules) })).toEqual({ ok: false, code: 'INVALID_POLICY' });
    expect(parsePolicy(Object.defineProperty({ ...policy }, 'extra', { value: 'synthetic-only' }))).toEqual({
      ok: false,
      code: 'INVALID_POLICY',
    });
    expect(parsePolicy({ ...policy, [Symbol('extra')]: 'synthetic-only' })).toEqual({ ok: false, code: 'INVALID_POLICY' });
  });

  it('returns a fixed failure when an input getter throws', () => {
    const input = {
      ...policy,
      get revision(): string {
        throw new Error('synthetic-only');
      },
    };
    expect(parsePolicy(input)).toEqual({ ok: false, code: 'INVALID_POLICY' });
  });

  it('returns a fixed failure for a revoked proxy', () => {
    const { proxy, revoke } = Proxy.revocable(policy, {});
    revoke();
    expect(parsePolicy(proxy)).toEqual({ ok: false, code: 'INVALID_POLICY' });
  });
});

const auditEvent = {
  provider: 'chatgpt',
  outcome: 'BLOCKED',
  categories: ['EMAIL', 'EMAIL', 'API_TOKEN'],
} as const satisfies AuditEvent;

describe('parseAuditEvent', () => {
  it('returns validated metadata and copies the categories array', () => {
    const result = parseAuditEvent(auditEvent);
    expect(result).toEqual(auditEvent);
    expect(result).not.toBe(auditEvent);
    expect(result?.categories).not.toBe(auditEvent.categories);
  });

  it('accepts an event without categories', () => {
    const input = { provider: 'claude', outcome: 'ALLOWED', categories: [] };
    expect(parseAuditEvent(input)).toEqual(input);
  });

  it('rejects inherited fields and metadata attached to categories', () => {
    expect(parseAuditEvent(Object.create(auditEvent))).toBeUndefined();
    const categories = Object.assign(['EMAIL'], { extra: 'synthetic-only' });
    expect(parseAuditEvent({ ...auditEvent, categories })).toBeUndefined();
    const sparseCategories = Array<unknown>(1);
    expect(parseAuditEvent({ ...auditEvent, categories: sparseCategories })).toBeUndefined();
  });

  it('rejects category getters without calling them', () => {
    let getterCalls = 0;
    const categories = Object.defineProperty(['EMAIL'], 0, {
      enumerable: true,
      get() {
        getterCalls++;
        return 'EMAIL';
      },
    });
    const result = parseAuditEvent({ ...auditEvent, categories });
    expect(getterCalls).toBe(0);
    expect(result).toBeUndefined();
  });

  it('rejects non-enumerable category indices', () => {
    const categories = Object.defineProperty(['EMAIL'], 0, { enumerable: false });
    expect(parseAuditEvent({ ...auditEvent, categories })).toBeUndefined();
  });

  it.each([
    null,
    { provider: auditEvent.provider, outcome: auditEvent.outcome },
    { provider: auditEvent.provider, categories: auditEvent.categories },
    { outcome: auditEvent.outcome, categories: auditEvent.categories },
    { ...auditEvent, provider: 'unknown' },
    { ...auditEvent, outcome: 'DELIVERED' },
    { ...auditEvent, categories: ['synthetic-only'] },
    { ...auditEvent, categories: [{ kind: 'EMAIL', count: 1 }] },
    { ...auditEvent, categories: 'EMAIL' },
    { ...auditEvent, raw: 'synthetic-only' },
    { ...auditEvent, timestamp: 0 },
  ])('rejects malformed input %#', (input) => {
    expect(parseAuditEvent(input)).toBeUndefined();
  });

  it('rejects input whose getter throws', () => {
    const input = {
      ...auditEvent,
      get provider(): string {
        throw new Error('synthetic-only');
      },
    };
    expect(parseAuditEvent(input)).toBeUndefined();
  });

  it('rejects a revoked proxy', () => {
    const { proxy, revoke } = Proxy.revocable(auditEvent, {});
    revoke();
    expect(parseAuditEvent(proxy)).toBeUndefined();
  });
});
