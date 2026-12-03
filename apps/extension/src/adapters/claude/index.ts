import type { Result } from '@lovconf/contracts';

import type { Adapter, Snapshot } from '../../ports';

const formMarker = 'data-lovconf-fixture';
const composerMarker = 'data-lovconf-composer';
const sendMarker = 'data-lovconf-send';
const fixtureName = 'claude';
const composerMode = 'plaintext-only';
const submitType = 'submit';
const formSelector = `form[${formMarker}="${fixtureName}"]`;
const composerSelector = `[${composerMarker}][contenteditable="${composerMode}"]`;
const sendSelector = `button[${sendMarker}][type="${submitType}"]`;
const fixtureSelectors = `${formSelector}, ${composerSelector}, ${sendSelector}`;

interface Controls {
  readonly form: HTMLFormElement;
  readonly composer: HTMLElement;
  readonly send: HTMLButtonElement;
}

interface State {
  readonly route: string;
  readonly controls: Controls | undefined;
  readonly text: string | undefined;
  readonly ready: boolean;
}

interface Replay {
  readonly controls: Controls;
  readonly revision: number;
  admitted: boolean;
}

const unavailable = { ok: false, code: 'ADAPTER_UNAVAILABLE' } as const;
const stale = { ok: false, code: 'STALE' } as const;
const commitFailed = { ok: false, code: 'COMMIT_FAILED' } as const;

export function createAdapter(): Adapter {
  // Live Claude paths require manual verification before enabling protection.
  return {
    provider: 'claude',
    isReady: () => false,
    read: () => unavailable,
    bind: () => () => {},
    replace: () => unavailable,
    commit: () => unavailable,
  };
}

function soleMatch<T extends Element>(root: ParentNode, selector: string): T | undefined {
  const matches = root.querySelectorAll<T>(selector);
  return matches.length === 1 ? matches[0] : undefined;
}

function resolveControls(document: Document): Controls | undefined {
  const form = soleMatch<HTMLFormElement>(document, formSelector);
  if (!form) return undefined;

  const composer = soleMatch<HTMLElement>(document, composerSelector);
  const send = soleMatch<HTMLButtonElement>(document, sendSelector);
  if (!composer || !form.contains(composer) || !send || !form.contains(send) || send.form !== form) return undefined;

  return { form, composer, send };
}

function sameControls(previous: Controls | undefined, next: Controls | undefined): boolean {
  return previous?.form === next?.form && previous?.composer === next?.composer && previous?.send === next?.send;
}

function readText(parent: Element): string {
  if (parent.childNodes.length === 1 && parent.firstElementChild?.localName === 'br') return '';

  let text = '';
  let first = true;
  let previousWasBlock = false;
  for (const child of parent.childNodes) {
    if (child.nodeType !== 1 && child.nodeType !== 3) continue;
    const element = child.nodeType === 1 ? (child as Element) : undefined;
    const block = element?.localName === 'div' || element?.localName === 'p';
    if (!first && (block || previousWasBlock)) text += '\n';
    text += element?.localName === 'br' ? '\n' : element ? readText(element) : (child.nodeValue ?? '');
    first = false;
    previousWasBlock = block;
  }
  return text;
}

function affectsReadinessAttribute(
  target: Element,
  name: string,
  oldValue: string | null,
  valueOf: (name: string) => string | null,
  send: HTMLButtonElement,
): boolean {
  const value = valueOf(name);
  if (value === oldValue) return false;
  switch (name) {
    case formMarker:
      return target.localName === 'form' && (value === fixtureName || oldValue === fixtureName);
    case composerMarker:
      return valueOf('contenteditable') === composerMode && (value === null || oldValue === null);
    case 'contenteditable':
      return valueOf(composerMarker) !== null && (value === composerMode || oldValue === composerMode);
    case sendMarker:
      return target.localName === 'button' && valueOf('type')?.toLowerCase() === submitType
        && (value === null || oldValue === null);
    case 'type':
      return target.localName === 'button' && valueOf(sendMarker) !== null
        && (value?.toLowerCase() === submitType) !== (oldValue?.toLowerCase() === submitType);
    case 'disabled':
      return (value === null || oldValue === null)
        && (target === send || (target.localName === 'fieldset' && target.contains(send)));
    case 'form':
      return target === send;
    case 'id': {
      const ownerId = send.getAttribute('form');
      return Boolean(ownerId && (ownerId === value || ownerId === oldValue));
    }
    default:
      return false;
  }
}

function affectsControlTree(record: MutationRecord, { composer, form, send }: Controls): boolean {
  if (composer.contains(record.target)) return true;
  return [...record.addedNodes, ...record.removedNodes].some((node) => (
    node.contains(composer) || node.contains(form) || node.contains(send)
    || (node.nodeType === 1 && ((node as Element).matches(fixtureSelectors) || (node as Element).querySelector(fixtureSelectors)))
  ));
}

function affectsReadiness(records: readonly MutationRecord[], controls: Controls | undefined): boolean {
  if (!controls) return false;
  const history = new Map<Element, Map<string, string | null>>();
  // Walk back from the final values, keeping each selector's attributes in the same moment of the batch.
  for (const record of [...records].reverse()) {
    if (record.type !== 'attributes') {
      if (affectsControlTree(record, controls)) return true;
      continue;
    }

    const name = record.attributeName;
    if (!name || record.attributeNamespace !== null) continue;
    const target = record.target as Element;
    let values = history.get(target);
    if (!values) {
      values = new Map();
      history.set(target, values);
    }
    const valueOf = (attribute: string): string | null => {
      const historicalValue = values.get(attribute);
      return historicalValue === undefined ? target.getAttribute(attribute) : historicalValue;
    };
    if (affectsReadinessAttribute(target, name, record.oldValue, valueOf, controls.send)) return true;
    values.set(name, record.oldValue);
  }
  return false;
}

// Test harness entry point. Production only uses the no-argument factory above.
export function createFixtureAdapter(document: Document): Adapter {
  const defaultView = document.defaultView;
  if (!defaultView) return createAdapter();
  const view = defaultView;

  let revision = 0;
  let state: State | undefined;
  let cleanup: (() => void) | undefined;
  let observer: MutationObserver | undefined;
  let invalidate: (() => void) | undefined;
  let composing: Element | undefined;
  let unrecoverable = false;
  let replacing = false;
  let replay: Replay | undefined;
  let consumedRevision: number | undefined;

  function synchronize(records: readonly MutationRecord[] = [], force = false): State {
    const pending = observer?.takeRecords() ?? [];
    const controls = resolveControls(document);
    const next: State = {
      route: view.location.href,
      controls,
      text: controls ? readText(controls.composer) : undefined,
      ready: Boolean(
        controls && !unrecoverable && controls.composer !== composing && !controls.send.matches(':disabled')
        && typeof view.HTMLFormElement.prototype.requestSubmit === 'function',
      ),
    };
    const previous = state;
    state = next;
    if (force || (previous && (
      previous.route !== next.route || previous.ready !== next.ready || previous.text !== next.text
      || !sameControls(previous.controls, controls)
      || affectsReadiness([...records, ...pending], previous.controls)
    ))) {
      revision += 1;
      invalidate?.();
    }
    return state ?? next;
  }

  function check(expected: Snapshot): Result<State & { controls: Controls }> {
    const current = synchronize();
    if (!cleanup || !current.ready || !current.controls) return unavailable;
    if (current.text !== expected.text || revision !== expected.revision) return stale;
    return { ok: true, value: { ...current, controls: current.controls } };
  }

  function markedControl(event: Event): Element | undefined {
    const node = event.target;
    const target = node instanceof view.Element ? node : undefined;
    if (event.type === 'submit') return target?.matches(formSelector) ? target : undefined;
    if (event.type === 'click') return target?.closest(sendSelector) ?? undefined;

    const key = event as KeyboardEvent;
    if (key.key !== 'Enter' || key.shiftKey || key.ctrlKey || key.altKey || key.metaKey || key.isComposing || key.keyCode === 229) {
      return undefined;
    }
    const composer = target?.closest(composerSelector) ?? undefined;
    return composer !== composing ? composer : undefined;
  }

  function bind(onAttempt: () => void, onInvalidate: () => void): () => void {
    cleanup?.();
    const controller = new view.AbortController();
    const options = { capture: true, signal: controller.signal };
    let notifiedThisTurn = false;
    let pendingSubmit: { timer: number; revision: number } | undefined;

    function notifyAttempt(): void {
      notifiedThisTurn = true;
      queueMicrotask(() => { notifiedThisTurn = false; });
      onAttempt();
    }

    function onSend(event: Event): void {
      const target = markedControl(event);
      if (!target?.closest(formSelector) || controller.signal.aborted) return;

      if (replay && !replay.admitted && event instanceof view.SubmitEvent && event.isTrusted && event.cancelable
          && !event.defaultPrevented && target === replay.controls.form && event.submitter === replay.controls.send) {
        const current = synchronize();
        if (!controller.signal.aborted && current.ready && revision === replay.revision) {
          replay.admitted = true;
          return;
        }
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.cancelable) {
        unrecoverable = true;
        synchronize();
        return;
      }

      const current = synchronize();
      if (controller.signal.aborted || !current.ready || !current.controls || current.text === undefined
          || replay || replacing || notifiedThisTurn || consumedRevision === revision || pendingSubmit?.revision === revision) return;
      if (target !== current.controls.composer && target !== current.controls.send && target !== current.controls.form) return;
      if (event instanceof view.KeyboardEvent && event.repeat) return;
      if (event instanceof view.SubmitEvent && event.submitter && event.submitter !== current.controls.send) return;

      if (event.type !== 'submit') {
        notifyAttempt();
        return;
      }

      // The form ignores nested requestSubmit calls while dispatching its original submit.
      const expected = { text: current.text, revision };
      view.clearTimeout(pendingSubmit?.timer);
      const timer = view.setTimeout(() => {
        pendingSubmit = undefined;
        if (controller.signal.aborted) return;
        const checked = check(expected);
        if (checked.ok && !controller.signal.aborted) notifyAttempt();
      }, 0);
      pendingSubmit = { timer, revision };
    }

    function onEdit(event: Event): void {
      const target = event.target instanceof view.Element ? event.target.closest(composerSelector) : null;
      if (!target?.closest(formSelector)) return;
      if (event.type === 'compositionstart') composing = target;
      if (event.type === 'compositionend' && target === composing) composing = undefined;
      synchronize([], true);
    }

    const onRoute = (): void => { synchronize([], true); };
    observer = new view.MutationObserver((records) => { synchronize(records); });
    observer.observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeOldValue: true,
      attributeFilter: [formMarker, composerMarker, sendMarker, 'contenteditable', 'type', 'form', 'disabled', 'id'],
    });
    for (const type of ['click', 'keydown', 'submit']) view.addEventListener(type, onSend, options);
    for (const type of ['input', 'compositionstart', 'compositionend']) view.addEventListener(type, onEdit, options);
    view.addEventListener('popstate', onRoute, options);
    view.addEventListener('hashchange', onRoute, options);
    view.navigation?.addEventListener('currententrychange', onRoute, options);

    function unbind(): void {
      if (cleanup !== unbind) return;
      controller.abort();
      view.clearTimeout(pendingSubmit?.timer);
      pendingSubmit = undefined;
      observer?.disconnect();
      observer = undefined;
      cleanup = undefined;
      invalidate = undefined;
      composing = undefined;
      unrecoverable = false;
      state = undefined;
      revision += 1;
    }

    cleanup = unbind;
    invalidate = onInvalidate;
    revision += 1;
    synchronize();
    return unbind;
  }

  return {
    provider: 'claude',
    isReady: () => synchronize().ready,
    read() {
      const current = synchronize();
      if (!current.ready || current.text === undefined) return unavailable;
      return { ok: true, value: { text: current.text, revision } };
    },
    bind,
    replace(expected, text) {
      if (replay || replacing) return stale;
      const checked = check(expected);
      if (!checked.ok) return checked;

      const before = checked.value;
      replacing = true;
      try {
        before.controls.composer.textContent = text;
        before.controls.composer.dispatchEvent(new view.InputEvent('input', {
          bubbles: true,
          composed: true,
          inputType: 'insertReplacementText',
        }));
        const after = synchronize();
        if (before.route !== after.route || !sameControls(before.controls, after.controls)) return stale;
        if (after.text !== text) return { ok: false, code: 'MASK_ERROR' };
        if (!cleanup || !after.ready) return unavailable;
        return { ok: true, value: { text: after.text, revision } };
      } catch {
        return { ok: false, code: 'MASK_ERROR' };
      } finally {
        replacing = false;
      }
    },
    commit(expected) {
      if (replay || replacing) return commitFailed;
      const checked = check(expected);
      if (!checked.ok) return checked;
      if (consumedRevision === revision) return stale;

      revision += 1;
      // The commit's own revision bump keeps the current draft consumed.
      consumedRevision = revision;
      const authorization: Replay = { controls: checked.value.controls, revision, admitted: false };
      replay = authorization;
      try {
        const { form, send } = checked.value.controls;
        view.HTMLFormElement.prototype.requestSubmit.call(form, send);
        return authorization.admitted ? { ok: true, value: 'DISPATCHED' } : commitFailed;
      } catch {
        return commitFailed;
      } finally {
        replay = undefined;
      }
    },
  };
}
