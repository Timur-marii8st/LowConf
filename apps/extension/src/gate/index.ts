import { parsePolicy, type Assessment, type FailureCode, type Policy, type Result } from '@lovconf/contracts';
import { evaluate, prepareMask } from '@lovconf/pipeline';
import { createMaskSession } from '@lovconf/sanitizer';
import type { SiteAdapter } from '../adapters/experimental/sites';
import type { AuditOutcome, AuditSink, DialogModel, GateUI, Snapshot, UserChoice } from '../ports';

const inactivityMs = 30 * 60 * 1000;
const screenTimeoutMs = 120_000;
type ScreenResult = 'clean' | 'warn' | 'business' | 'error';
type Categories = DialogModel['categories'];
type GateStatus = Parameters<GateUI['setStatus']>[0];

export interface GateOptions {
  readonly adapter: SiteAdapter;
  readonly ui: GateUI & { readonly showBusiness?: GateUI['show'] };
  readonly audit: AuditSink;
  readonly policy?: unknown;
  readonly screen?: (text: string, signal: AbortSignal, revision: string) => Promise<ScreenResult>;
}

interface CheckedAttempt {
  readonly snapshot: Snapshot;
  readonly policy: Policy;
  readonly epoch: number;
}

interface PendingScreen {
  readonly controller: AbortController;
  readonly timer: ReturnType<typeof setTimeout>;
  readonly deadline: number;
  readonly attempt: CheckedAttempt;
  readonly action: 'ALLOW' | 'WARN';
  readonly categories: Categories;
}

interface Dialog {
  readonly id: symbol;
  readonly categories: Categories;
  readonly approval?:
    | { readonly action: 'WARN'; readonly ruleAction: 'ALLOW' | 'WARN'; readonly attempt: CheckedAttempt }
    | { readonly action: 'MASK'; readonly attempt: CheckedAttempt };
}

function categoriesOf({ findings }: Assessment): Categories {
  const counts = new Map<Categories[number]['kind'], number>();
  for (const { kind } of findings) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return Array.from(counts, ([kind, count]) => ({ kind, count }));
}

function checkedPolicy(input: unknown): Policy | undefined {
  const result = parsePolicy(input);
  return result.ok ? result.value : undefined;
}

export function startGate({ adapter, ui, audit, screen, policy: initialPolicy }: GateOptions): {
  setPolicy(input: unknown): void;
  dispose(): void;
} {
  const session = createMaskSession();
  let policy = checkedPolicy(initialPolicy);
  let epoch = 0;
  let dialog: Dialog | undefined;
  let pending: PendingScreen | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let expiresAt: number | undefined;
  // Policy updates and inactivity can revoke approvals without advancing the adapter revision.
  let attemptedRevision: number | undefined;
  let bound = false;
  let disposed = false;
  let busy = false;
  let attemptedThisTurn = false;
  let replacing = false;
  let status: GateStatus | undefined;
  let refreshing = false;
  let unbind: (() => void) | undefined;

  function record(outcome: AuditOutcome, categories: Categories): void {
    if (adapter.provider !== 'chatgpt' && adapter.provider !== 'claude') return;
    try {
      void audit.record({ provider: adapter.provider, outcome, categories: categories.map(({ kind }) => kind) })
        .catch(() => undefined);
    } catch {
      // Audit cannot participate in send decisions.
    }
  }

  function ready(): boolean {
    try {
      return !disposed && bound && adapter.isReady();
    } catch {
      return false;
    }
  }

  function setStatus(next: GateStatus): void {
    if (status === next) return;
    ui.setStatus(next);
    status = next;
  }

  function refreshStatus(): void {
    if (refreshing || pending) return;
    refreshing = true;
    try {
      setStatus(ready() && policy ? 'READY' : 'DEGRADED');
    } finally {
      refreshing = false;
    }
  }

  function clearSession(): void {
    clearTimeout(timeout);
    timeout = undefined;
    expiresAt = undefined;
    session.clear();
  }

  function closeDialog(): void {
    dialog = undefined;
    ui.close();
  }

  function invalidate(): void {
    epoch += 1;
    if (pending) {
      clearTimeout(pending.timer);
      pending.controller.abort();
      pending = undefined;
    }
    // C4: the adapter's invalidation signal cannot distinguish a text edit from a
    // composer or chat change. Clear the session on any such signal or timeout.
    // The guarded replacement below handles its own synchronous edit and readback.
    if (!replacing) clearSession();
    closeDialog();
    if (!busy) refreshStatus();
  }

  function touch(): void {
    clearTimeout(timeout);
    expiresAt = Date.now() + inactivityMs;
    timeout = setTimeout(invalidate, inactivityMs);
  }

  function expire(): void {
    // A backgrounded tab may process user input before a throttled timer fires.
    if (expiresAt !== undefined && Date.now() >= expiresAt) invalidate();
  }

  function read(): Result<Snapshot> {
    try {
      return adapter.read();
    } catch {
      return { ok: false, code: 'ADAPTER_UNAVAILABLE' };
    }
  }

  function verify({ snapshot, epoch: checkedEpoch, policy: checked }: CheckedAttempt): Result<Snapshot> {
    if (!ready()) return { ok: false, code: 'ADAPTER_UNAVAILABLE' };
    if (epoch !== checkedEpoch || policy !== checked) return { ok: false, code: 'STALE' };
    const current = read();
    if (!current.ok) return current;
    if (epoch !== checkedEpoch || policy !== checked || current.value.text !== snapshot.text ||
        current.value.revision !== snapshot.revision) return { ok: false, code: 'STALE' };
    return current;
  }

  function show(model: DialogModel, approval?: Dialog['approval'], business = false): void {
    if (disposed) return;
    const id = Symbol();
    dialog = { id, categories: model.categories, ...(approval && { approval }) };
    touch();
    refreshStatus();
    if (dialog?.id !== id) return;
    if (business && ui.showBusiness) ui.showBusiness(model, choice => choose(id, choice));
    else ui.show(model, choice => choose(id, choice));
  }

  function failure(code: FailureCode, categories: Categories = [], outcome: AuditOutcome = 'CHECK_FAILED'): void {
    record(outcome, categories);
    show({ action: 'BLOCK', categories, failureCode: code });
  }

  function commit(attempt: CheckedAttempt, categories: Categories, outcome: 'ALLOWED' | 'WARN_CONFIRMED'): void {
    const verified = verify(attempt);
    if (!verified.ok) {
      failure(verified.code, categories);
      return;
    }
    if (attemptedRevision === attempt.snapshot.revision) return;
    attemptedRevision = attempt.snapshot.revision;
    try {
      const dispatched = adapter.commit(attempt.snapshot);
      if (dispatched.ok && dispatched.value === 'DISPATCHED') {
        record(outcome, categories);
        return;
      }
    } catch {
      // Acknowledge only a successful guarded dispatch.
    }
    failure('COMMIT_FAILED', categories, 'DISPATCH_FAILED');
  }

  function mask(attempt: CheckedAttempt, categories: Categories): void {
    const verified = verify(attempt);
    if (!verified.ok) {
      clearSession();
      failure(verified.code, categories);
      return;
    }
    const prepared = prepareMask(attempt.snapshot.text, attempt.policy, session);
    if (!prepared.ok) {
      clearSession();
      failure(prepared.code, categories);
      return;
    }

    const expectedText = prepared.value.text;
    let replaced: Result<Snapshot>;
    replacing = true;
    try {
      replaced = adapter.replace(attempt.snapshot, expectedText);
    } catch {
      replaced = { ok: false, code: 'MASK_ERROR' };
    } finally {
      replacing = false;
    }
    // The adapter may synchronously invalidate while applying its own edit.
    // Preserve the aliases only after exact readback at the resulting revision.
    const replacementEpoch = epoch;
    const readback = replaced.ok ? read() : replaced;
    if (!replaced.ok || !readback.ok || disposed || policy !== attempt.policy || epoch !== replacementEpoch ||
        replaced.value.text !== expectedText || readback.value.text !== expectedText ||
        replaced.value.revision !== readback.value.revision) {
      clearSession();
      failure('MASK_ERROR', categories);
      return;
    }
    touch();
    record('MASK_APPLIED', categories);
  }

  function choose(id: symbol, choice: UserChoice): void {
    if (disposed || busy) return;
    expire();
    if (dialog?.id !== id) return;
    const { approval, categories } = dialog;
    if (choice !== 'CANCEL' && !(
      (approval?.action === 'WARN' && choice === 'CONFIRM_WARN') ||
      (approval?.action === 'MASK' && choice === 'APPLY_MASK')
    )) return;

    busy = true;
    try {
      closeDialog();
      if (choice === 'CANCEL') {
        clearSession();
        if (approval) record('CANCELLED', categories);
      } else if (approval?.action === 'MASK') {
        mask(approval.attempt, categories);
      } else if (approval?.action === 'WARN') {
        const { attempt } = approval;
        const reassessed = evaluate(attempt.snapshot.text, attempt.policy);
        if (reassessed.decision.action !== approval.ruleAction ||
            reassessed.policyRevision !== attempt.policy.revision) {
          failure(reassessed.decision.failureCode ?? 'STALE', categories);
        } else {
          commit(attempt, categories, 'WARN_CONFIRMED');
        }
      }
    } finally {
      busy = false;
      refreshStatus();
    }
  }

  function finishScreen(controller: AbortController, result: ScreenResult): void {
    // A cancelled worker can settle after a new attempt has already started.
    if (pending?.controller !== controller || controller.signal.aborted) return;
    const { timer, deadline, attempt, action, categories } = pending;
    pending = undefined;
    clearTimeout(timer);
    busy = true;
    try {
      // A throttled tab can receive a result before its timeout callback runs.
      if (Date.now() >= deadline || (result !== 'clean' && result !== 'warn' && result !== 'business')) {
        controller.abort();
        if (epoch === attempt.epoch && !disposed) failure('DETECTOR_ERROR', categories);
      } else if (action === 'ALLOW' && result === 'clean') {
        commit(attempt, categories, 'ALLOWED');
      } else {
        const verified = verify(attempt);
        if (!verified.ok) {
          failure(verified.code, categories);
          return;
        }
        show({ action: 'WARN', categories: action === 'WARN' ? categories : [] },
          { action: 'WARN', ruleAction: action, attempt }, result === 'business');
      }
    } finally {
      busy = false;
      refreshStatus();
    }
  }

  async function runScreen(controller: AbortController): Promise<void> {
    if (!screen || pending?.controller !== controller) return;
    let result: ScreenResult;
    try {
      result = await screen(pending.attempt.snapshot.text, controller.signal, pending.attempt.policy.revision);
    } catch {
      result = 'error';
    }
    finishScreen(controller, result);
  }

  function onAttempt(): void {
    if (!bound || disposed || busy || pending) return;
    expire();
    if (dialog || attemptedThisTurn) return;
    attemptedThisTurn = true;
    queueMicrotask(() => { attemptedThisTurn = false; });
    busy = true;
    try {
      if (!ready()) {
        failure('ADAPTER_UNAVAILABLE');
        return;
      }
      if (!policy) {
        failure('INVALID_POLICY');
        return;
      }
      setStatus('CHECKING');
      touch();
      const checkedEpoch = epoch;
      const checked = policy;
      const snapshot = read();
      if (!snapshot.ok || epoch !== checkedEpoch || policy !== checked) {
        failure(snapshot.ok ? 'STALE' : snapshot.code);
        return;
      }
      if (attemptedRevision === snapshot.value.revision) return;
      const { text, revision } = snapshot.value;
      const attempt = { snapshot: { text, revision }, policy: checked, epoch: checkedEpoch };
      const assessment = evaluate(attempt.snapshot.text, checked);
      const categories = categoriesOf(assessment);
      const { action, failureCode, reason } = assessment.decision;
      if (reason === 'CHECK_FAILED') {
        failure(failureCode ?? 'DETECTOR_ERROR', categories);
      } else if (action === 'BLOCK') {
        record('BLOCKED', categories);
        show({ action, categories });
      } else if (action === 'MASK') {
        show({ action, categories }, { action, attempt });
      } else if (screen) {
        const controller = new AbortController();
        pending = {
          attempt, action, categories, controller,
          deadline: Date.now() + screenTimeoutMs,
          timer: setTimeout(() => finishScreen(controller, 'error'), screenTimeoutMs),
        };
        void runScreen(controller);
      } else if (action === 'ALLOW') {
        commit(attempt, categories, 'ALLOWED');
      } else {
        show({ action, categories }, { action, ruleAction: action, attempt });
      }
    } finally {
      busy = false;
      refreshStatus();
    }
  }

  try {
    unbind = adapter.bind(onAttempt, invalidate);
    bound = true;
  } catch {
    // The adapter cannot establish capture, so the status stays degraded.
  }
  refreshStatus();

  return {
    setPolicy(input) {
      if (disposed) return;
      policy = checkedPolicy(input);
      invalidate();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      bound = false;
      try {
        unbind?.();
      } finally {
        invalidate();
      }
    },
  };
}
