import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import * as pipeline from '@lovconf/pipeline';
import { DEFAULT_POLICY } from '@lovconf/policy';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Adapter, AuditSink, GateUI, UserChoice } from '../ports';
import { startGate, type GateOptions } from './index';

type Screen = NonNullable<GateOptions['screen']>;
type Verdict = Awaited<ReturnType<Screen>>;
const text = 'synthetic-canary';
const host = 'dev.example.internal';
const email = 'synthetic@example.test';
const disposals: (() => void)[] = [];

afterEach(() => {
  for (const dispose of disposals.splice(0)) dispose();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function deferred() {
  let resolve!: (result: Verdict) => void;
  const promise = new Promise<Verdict>((done) => { resolve = done; });
  return { promise, resolve };
}

function setup(initial = text, policy: unknown = DEFAULT_POLICY) {
  const snapshot = { text: initial, revision: 1 };
  let attempt!: () => void;
  let invalidate!: () => void;
  let choose!: (choice: UserChoice) => void;
  const commit = vi.fn<Adapter['commit']>(() => {
    attempt();
    return { ok: true, value: 'DISPATCHED' };
  });
  const adapter: Adapter = {
    provider: 'chatgpt',
    isReady: () => true,
    read: () => ({ ok: true, value: snapshot }),
    bind(onAttempt, onInvalidate) {
      attempt = onAttempt;
      invalidate = onInvalidate;
      return () => {};
    },
    replace: vi.fn(),
    commit,
  };
  const show = vi.fn<GateUI['show']>((_model, callback) => { choose = callback; });
  const setStatus = vi.fn<GateUI['setStatus']>();
  const record = vi.fn<AuditSink['record']>().mockResolvedValue(undefined);
  const check = deferred();
  const screen = vi.fn<Screen>(() => check.promise);
  const showBusiness = vi.fn<GateUI['show']>((_model, callback) => { choose = callback; });
  const gate = startGate({ adapter, policy, screen, ui: { show, showBusiness, close: vi.fn(), setStatus }, audit: { record } });
  disposals.push(gate.dispose);
  return {
    gate, attempt, invalidate, snapshot, screen, commit, record, show, showBusiness, setStatus,
    choice: () => choose, resolve: check.resolve, signal: () => screen.mock.calls[0]?.[1],
  };
}

describe('automatic screening', () => {
  it('requires explicit consent for commercial facts and invalidates a stale choice', async () => {
    const t = setup();
    t.attempt();
    t.resolve('business');
    await Promise.resolve();
    expect(t.showBusiness).toHaveBeenCalledExactlyOnceWith({ action: 'WARN', categories: [] }, expect.any(Function));
    expect(t.show).not.toHaveBeenCalled();
    const approve = t.choice();
    t.invalidate();
    approve('CONFIRM_WARN');
    expect(t.commit).not.toHaveBeenCalled();
  });

  it('holds CHECKING, drops repeated attempts and dispatches a clean result once', async () => {
    const t = setup();
    t.attempt();
    await Promise.resolve();
    t.attempt();
    expect(t.setStatus).toHaveBeenLastCalledWith('CHECKING');
    expect(t.commit).not.toHaveBeenCalled();
    expect(t.show).not.toHaveBeenCalled();
    expect(t.record).not.toHaveBeenCalled();
    t.resolve('clean');
    await Promise.resolve();
    t.attempt();
    expect(t.screen).toHaveBeenCalledExactlyOnceWith(text, expect.any(AbortSignal), DEFAULT_POLICY.revision);
    expect(t.commit).toHaveBeenCalledExactlyOnceWith(t.snapshot);
    expect(t.setStatus).toHaveBeenLastCalledWith('READY');
    expect(t.record).toHaveBeenCalledExactlyOnceWith({ provider: 'chatgpt', outcome: 'ALLOWED', categories: [] });
  });

  it('promotes ALLOW to a category-free WARN and consumes confirmation without another scan', async () => {
    const t = setup(host, { ...DEFAULT_POLICY, rules: { ...DEFAULT_POLICY.rules, INTERNAL_HOST: 'ALLOW' } });
    t.attempt();
    t.resolve('warn');
    await Promise.resolve();
    expect(t.show).toHaveBeenCalledExactlyOnceWith({ action: 'WARN', categories: [] }, expect.any(Function));
    const confirm = t.choice();
    confirm('APPLY_MASK');
    t.attempt();
    expect(t.commit).not.toHaveBeenCalled();
    confirm('CONFIRM_WARN');
    confirm('CONFIRM_WARN');
    t.attempt();
    expect(t.screen).toHaveBeenCalledTimes(1);
    expect(t.commit).toHaveBeenCalledExactlyOnceWith(t.snapshot);
    expect(t.record).toHaveBeenCalledExactlyOnceWith({ provider: 'chatgpt', outcome: 'WARN_CONFIRMED', categories: [] });
  });

  it.each(['clean', 'warn'] as const)('retains rule WARN and its categories after %s', async (result) => {
    const t = setup(host);
    t.attempt();
    expect(t.show).not.toHaveBeenCalled();
    t.resolve(result);
    await Promise.resolve();
    expect(t.show).toHaveBeenCalledExactlyOnceWith({
      action: 'WARN', categories: [{ kind: 'INTERNAL_HOST', count: 1 }],
    }, expect.any(Function));
    expect(t.commit).not.toHaveBeenCalled();
    t.choice()('CONFIRM_WARN');
    expect(t.commit).toHaveBeenCalledExactlyOnceWith(t.snapshot);
    expect(t.screen).toHaveBeenCalledTimes(1);
  });

  it.each(['BLOCK', 'MASK', 'CHECK_FAILED'] as const)('does not screen after %s', (action) => {
    const failed = action === 'CHECK_FAILED';
    const t = failed ? setup('x'.repeat(MAX_TEXT_LENGTH + 1)) :
      setup(email, { ...DEFAULT_POLICY, rules: { ...DEFAULT_POLICY.rules, EMAIL: action } });
    t.attempt();
    expect(t.show).toHaveBeenCalledWith(expect.objectContaining({ action: failed ? 'BLOCK' : action }), expect.any(Function));
    expect(t.screen).not.toHaveBeenCalled();
    expect(t.commit).not.toHaveBeenCalled();
  });

  it.each(['invalidate', 'policy', 'dispose'] as const)('aborts on %s and ignores stale completions', async (event) => {
    vi.useFakeTimers();
    const t = setup();
    t.attempt();
    await Promise.resolve();
    if (event === 'dispose') t.gate.dispose();
    else if (event === 'policy') t.gate.setPolicy(DEFAULT_POLICY);
    else t.invalidate();
    expect(t.signal()?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    const next = deferred();
    t.screen.mockReturnValueOnce(next.promise);
    t.attempt();
    t.resolve('clean');
    await Promise.resolve();
    expect(t.commit).not.toHaveBeenCalled();
    expect(t.show).not.toHaveBeenCalled();
    expect(t.record).not.toHaveBeenCalled();
    if (event === 'dispose') {
      expect(t.screen).toHaveBeenCalledTimes(1);
      expect(t.setStatus).toHaveBeenLastCalledWith('DEGRADED');
    } else {
      expect(t.setStatus).toHaveBeenLastCalledWith('CHECKING');
      next.resolve('clean');
      await Promise.resolve();
      expect(t.commit).toHaveBeenCalledTimes(1);
    }
  });

  it.each(['error', 'throw', 'reject', 'timeout', 'throttled timeout'] as const)(
    'blocks safely on %s even if a clean result arrives later', async (event) => {
      vi.useFakeTimers();
      const t = setup(host);
      if (event === 'throw') t.screen.mockImplementationOnce(() => { throw new Error(text); });
      if (event === 'reject') t.screen.mockRejectedValueOnce(new Error(text));
      t.attempt();
      if (event === 'error') t.resolve('error');
      if (event === 'timeout') {
        vi.advanceTimersByTime(119_999);
        expect(t.show).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(t.signal()?.aborted).toBe(true);
      }
      if (event === 'throttled timeout') vi.setSystemTime(Date.now() + 120_000);
      t.resolve('clean');
      await Promise.resolve();
      expect(t.show).toHaveBeenCalledExactlyOnceWith({
        action: 'BLOCK', failureCode: 'DETECTOR_ERROR', categories: [{ kind: 'INTERNAL_HOST', count: 1 }],
      }, expect.any(Function));
      expect(t.record).toHaveBeenCalledExactlyOnceWith({
        provider: 'chatgpt', outcome: 'CHECK_FAILED', categories: ['INTERNAL_HOST'],
      });
      t.choice()('CONFIRM_WARN');
      expect(t.commit).not.toHaveBeenCalled();
    },
  );

  it.each(['clean', 'warn'] as const)('checks the revision before acting on %s', async (result) => {
    const t = setup();
    t.attempt();
    t.snapshot.revision++;
    t.resolve(result);
    await Promise.resolve();
    expect(t.commit).not.toHaveBeenCalled();
    expect(t.show).toHaveBeenCalledWith({ action: 'BLOCK', categories: [], failureCode: 'STALE' }, expect.any(Function));
  });

  it.each(['text', 'revision', 'rules', 'policy', 'cancel'] as const)(
    'rejects model warning confirmation after a change to %s', async (change) => {
      const t = setup();
      t.attempt();
      t.resolve('warn');
      await Promise.resolve();
      const confirm = t.choice();
      if (change === 'text') t.snapshot.text = 'Another synthetic prompt';
      if (change === 'revision') t.snapshot.revision++;
      if (change === 'rules') vi.spyOn(pipeline, 'evaluate').mockReturnValueOnce(pipeline.evaluate(host, DEFAULT_POLICY));
      if (change === 'policy') t.gate.setPolicy(DEFAULT_POLICY);
      if (change === 'cancel') confirm('CANCEL');
      confirm('CONFIRM_WARN');
      expect(t.commit).not.toHaveBeenCalled();
      expect(t.screen).toHaveBeenCalledTimes(1);
    },
  );
});
