import { DEFAULT_POLICY } from '@lovconf/policy';
import * as pipeline from '@lovconf/pipeline';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_TEXT_LENGTH, type Result } from '@lovconf/contracts';
import type { Adapter, AuditSink, DialogModel, Snapshot, UserChoice } from '../ports';
import { startGate } from './index';

const canary = 'synthetic-canary';
const email = `${canary}@example.test`;
const host = 'dev.example.internal';
const disposals: (() => void)[] = [];

afterEach(() => {
  for (const dispose of disposals.splice(0)) dispose();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function setup(initialText: string, policy: unknown = DEFAULT_POLICY) {
  let snapshot = { text: initialText, revision: 1 };
  let onAttempt = () => {};
  let onInvalidate = () => {};
  let bound = false;
  let ready = true;
  let choose: ((choice: UserChoice) => void) | undefined;
  const unbind = vi.fn(() => { bound = false; });
  const adapter = {
    provider: 'chatgpt' as const,
    isReady: vi.fn(() => ready && bound),
    bind: vi.fn((attempt: () => void, invalidate: () => void) => {
      onAttempt = attempt;
      onInvalidate = invalidate;
      bound = true;
      return unbind;
    }),
    read: vi.fn((): Result<Snapshot> => ({ ok: true, value: snapshot })),
    replace: vi.fn((expected: Snapshot, text: string): Result<Snapshot> => {
      snapshot = { text, revision: expected.revision + 1 };
      onInvalidate();
      return { ok: true, value: snapshot };
    }),
    commit: vi.fn<Adapter['commit']>(() => {
      onAttempt();
      return { ok: true, value: 'DISPATCHED' };
    }),
  };
  const ui = {
    show: vi.fn((_model: DialogModel, callback: (choice: UserChoice) => void) => { choose = callback; }),
    close: vi.fn(() => { choose = undefined; }),
    setStatus: vi.fn(),
  };
  const audit = { record: vi.fn<AuditSink['record']>(() => Promise.resolve()) };
  const gate = startGate({ adapter, ui, audit, policy });
  disposals.push(gate.dispose);

  return {
    adapter, ui, audit, gate, unbind,
    attempt: () => onAttempt(),
    choice: () => choose,
    edit(text: string, { notify = true, advance = true } = {}) {
      snapshot = { text, revision: advance ? snapshot.revision + 1 : snapshot.revision };
      if (notify) onInvalidate();
    },
    readiness(value: boolean) { ready = value; onInvalidate(); },
    route: () => onInvalidate(),
  };
}

describe('gate', () => {
  it('binds before READY and admits a clean snapshot exactly once despite duplicate attempts', async () => {
    const { attempt, adapter, ui, audit } = setup('Explain a loop.');
    expect(adapter.bind).toHaveBeenCalledBefore(ui.setStatus);
    expect(ui.setStatus).toHaveBeenLastCalledWith('READY');
    attempt();
    attempt();
    await Promise.resolve();
    attempt();
    expect(adapter.commit).toHaveBeenCalledExactlyOnceWith({ text: 'Explain a loop.', revision: 1 });
    expect(ui.show).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledExactlyOnceWith({ provider: 'chatgpt', outcome: 'ALLOWED', categories: [] });
  });

  it.each(['policy update', 'inactivity timeout'] as const)('keeps a consumed revision after a %s', async (invalidation) => {
    vi.useFakeTimers();
    const text = 'Explain a loop.';
    const { attempt, adapter, gate, edit } = setup(text);
    attempt();
    await Promise.resolve();

    if (invalidation === 'policy update') gate.setPolicy({ ...DEFAULT_POLICY, revision: 'new-policy' });
    else vi.advanceTimersByTime(30 * 60 * 1000);

    attempt();
    expect(adapter.commit).toHaveBeenCalledExactlyOnceWith({ text, revision: 1 });
    await Promise.resolve();

    edit(text);
    attempt();
    expect(adapter.commit.mock.calls).toEqual([[{ text, revision: 1 }], [{ text, revision: 2 }]]);
  });

  it('fails closed on unavailable capture or malformed policy', async () => {
    const { attempt, gate, adapter, ui, choice, readiness } = setup('Explain a loop.', null);
    expect(ui.setStatus).toHaveBeenLastCalledWith('DEGRADED');
    attempt();
    expect(ui.show).toHaveBeenLastCalledWith({ action: 'BLOCK', categories: [], failureCode: 'INVALID_POLICY' }, expect.any(Function));
    choice()?.('CONFIRM_WARN');
    gate.setPolicy(DEFAULT_POLICY);
    readiness(false);
    await Promise.resolve();
    attempt();
    expect(ui.setStatus).toHaveBeenLastCalledWith('DEGRADED');
    expect(ui.show).toHaveBeenLastCalledWith({ action: 'BLOCK', categories: [], failureCode: 'ADAPTER_UNAVAILABLE' }, expect.any(Function));
    expect(adapter.commit).not.toHaveBeenCalled();
  });

  it('accepts only WARN confirmation for the current snapshot and consumes it once', () => {
    const { attempt, adapter, ui, audit, choice } = setup(host);
    attempt();
    attempt();
    expect(ui.show).toHaveBeenCalledTimes(1);
    const confirm = choice();
    confirm?.('APPLY_MASK');
    expect(adapter.commit).not.toHaveBeenCalled();
    expect(adapter.replace).not.toHaveBeenCalled();
    confirm?.('CONFIRM_WARN');
    confirm?.('CONFIRM_WARN');
    expect(adapter.commit).toHaveBeenCalledExactlyOnceWith({ text: host, revision: 1 });
    expect(audit.record).toHaveBeenCalledExactlyOnceWith({ provider: 'chatgpt', outcome: 'WARN_CONFIRMED', categories: ['INTERNAL_HOST'] });
  });

  it.each(['text', 'revision', 'route', 'policy', 'readiness', 'cancel', 'timeout', 'throttled timeout', 'dispose'] as const)(
    'rejects confirmation after %s changes', (change) => {
      vi.useFakeTimers();
      const test = setup(host);
      test.attempt();
      const confirm = test.choice();
      const changes = {
        text: () => test.edit('Other synthetic text', { advance: false, notify: false }),
        revision: () => test.edit(host, { notify: false }),
        route: test.route,
        policy: () => test.gate.setPolicy({ ...DEFAULT_POLICY, revision: 'new-rules' }),
        readiness: () => test.readiness(false),
        cancel: () => confirm?.('CANCEL'),
        timeout: () => vi.advanceTimersByTime(30 * 60 * 1000),
        'throttled timeout': () => vi.setSystemTime(Date.now() + 30 * 60 * 1000),
        dispose: test.gate.dispose,
      };
      changes[change]();
      confirm?.('CONFIRM_WARN');
      expect(test.adapter.commit).not.toHaveBeenCalled();
      if (change === 'dispose') {
        test.gate.dispose();
        test.attempt();
        expect(test.unbind).toHaveBeenCalledTimes(1);
        expect(test.ui.setStatus).toHaveBeenLastCalledWith('DEGRADED');
        expect(vi.getTimerCount()).toBe(0);
      }
    },
  );

  it('never commits BLOCK and exposes only enum/counts to the dialog and audit', () => {
    const { attempt, adapter, choice, ui, audit } = setup(email, {
      ...DEFAULT_POLICY, rules: { ...DEFAULT_POLICY.rules, EMAIL: 'BLOCK' },
    });
    attempt();
    choice()?.('CONFIRM_WARN');
    choice()?.('APPLY_MASK');
    choice()?.('CANCEL');
    expect(adapter.commit).not.toHaveBeenCalled();
    expect(adapter.replace).not.toHaveBeenCalled();
    expect(ui.show).toHaveBeenCalledExactlyOnceWith({ action: 'BLOCK', categories: [{ kind: 'EMAIL', count: 1 }] }, expect.any(Function));
    expect(audit.record).toHaveBeenCalledExactlyOnceWith({ provider: 'chatgpt', outcome: 'BLOCKED', categories: ['EMAIL'] });
    expect(JSON.stringify([ui.show.mock.calls, audit.record.mock.calls])).not.toContain(canary);
  });

  it('replaces and reads back MASK without dispatch and requires a separate attempt for a residual WARN', async () => {
    const { attempt, adapter, choice, ui, audit } = setup(`${email} ${host}`);
    attempt();
    const apply = choice();
    apply?.('APPLY_MASK');
    apply?.('APPLY_MASK');
    expect(adapter.replace).toHaveBeenCalledExactlyOnceWith({ text: `${email} ${host}`, revision: 1 }, `[EMAIL_1] ${host}`);
    expect(adapter.read).toHaveBeenCalledTimes(3);
    expect(adapter.commit).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledExactlyOnceWith({ provider: 'chatgpt', outcome: 'MASK_APPLIED', categories: ['EMAIL', 'INTERNAL_HOST'] });
    await Promise.resolve();
    attempt();
    expect(ui.show).toHaveBeenLastCalledWith({ action: 'WARN', categories: [{ kind: 'INTERNAL_HOST', count: 1 }] }, expect.any(Function));
    choice()?.('CONFIRM_WARN');
    expect(adapter.commit).toHaveBeenCalledExactlyOnceWith({ text: `[EMAIL_1] ${host}`, revision: 2 });
  });

  it('rejects a successful-looking replacement whose actual readback disagrees', () => {
    const { attempt, adapter, choice, audit, ui } = setup(email);
    attempt();
    adapter.replace.mockReturnValueOnce({ ok: true, value: { text: '[EMAIL_1]', revision: 2 } });
    choice()?.('APPLY_MASK');
    expect(ui.show).toHaveBeenLastCalledWith({ action: 'BLOCK', categories: [{ kind: 'EMAIL', count: 1 }], failureCode: 'MASK_ERROR' }, expect.any(Function));
    expect(audit.record).toHaveBeenCalledExactlyOnceWith({ provider: 'chatgpt', outcome: 'CHECK_FAILED', categories: ['EMAIL'] });
    expect(adapter.commit).not.toHaveBeenCalled();
  });

  it('clears aliases after preparation fails on an oversized replacement', () => {
    const prepare = vi.spyOn(pipeline, 'prepareMask');
    const shortEmail = 'a@b.test';
    const { attempt, adapter, choice, ui } = setup(`${' '.repeat(MAX_TEXT_LENGTH - shortEmail.length)}${shortEmail}`);
    attempt();
    choice()?.('APPLY_MASK');
    expect(ui.show).toHaveBeenLastCalledWith({ action: 'BLOCK', categories: [{ kind: 'EMAIL', count: 1 }], failureCode: 'UNSAFE_MASK' }, expect.any(Function));
    expect(adapter.replace).not.toHaveBeenCalled();
    const session = prepare.mock.calls[0]?.[2];
    expect(session).toBeDefined();
    if (!session) throw new Error('Expected the gate to provide its masking session');
    expect(pipeline.prepareMask(email, DEFAULT_POLICY, session)).toMatchObject({ ok: true, value: { text: '[EMAIL_1]' } });
  });

  it.each(['read', 'replace', 'commit'] as const)('reports safe details when %s throws', (operation) => {
    const { attempt, adapter, choice, audit, ui } = setup(operation === 'replace' ? email : canary);
    adapter[operation].mockImplementationOnce(() => { throw new Error(canary); });
    attempt();
    if (operation === 'replace') choice()?.('APPLY_MASK');
    const codes = { read: 'ADAPTER_UNAVAILABLE', replace: 'MASK_ERROR', commit: 'COMMIT_FAILED' };
    expect(ui.show).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'BLOCK', failureCode: codes[operation] }), expect.any(Function));
    expect(JSON.stringify([ui.show.mock.calls, audit.record.mock.calls])).not.toContain(canary);
    expect(adapter.commit).toHaveBeenCalledTimes(operation === 'commit' ? 1 : 0);
  });

  it('does not make audit failures part of guarded dispatch', () => {
    const { attempt, adapter, audit, ui } = setup('Explain a loop.');
    audit.record.mockRejectedValueOnce(new Error(canary));
    attempt();
    expect(adapter.commit).toHaveBeenCalledTimes(1);
    expect(ui.show).not.toHaveBeenCalled();
  });
});
