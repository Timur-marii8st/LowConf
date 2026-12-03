import type { Result } from '@lovconf/contracts';

import type { Adapter, Snapshot } from '../../ports';

const formSelector = 'form[data-lovconf-fixture="claude"]';
const composerSelector = '[data-lovconf-composer][contenteditable="plaintext-only"]';
const sendSelector = 'button[data-lovconf-send][type="submit"]';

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

function affectsCurrentControls(record: MutationRecord, controls: Controls | undefined): boolean {
  if (!controls) return false;
  const { composer, form, send } = controls;
  if (record.type === 'attributes') {
    return record.target === composer || record.target === form || record.target.contains(send);
  }
  if (composer.contains(record.target)) return true;
  const fixtureSelectors = `${formSelector}, ${composerSelector}, ${sendSelector}`;
  return [...record.addedNodes, ...record.removedNodes].some((node) => (
    node.contains(composer) || node.contains(form) || node.contains(send)
    || (node.nodeType === 1 && ((node as Element).matches(fixtureSelectors) || (node as Element).querySelector(fixtureSelectors)))
  ));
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
      || [...records, ...pending].some((record) => affectsCurrentControls(record, previous.controls))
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
      if (controller.signal.aborted || !current.ready || !current.controls || replay || replacing || notifiedThisTurn) return;
      if (target !== current.controls.composer && target !== current.controls.send && target !== current.controls.form) return;
      if (event instanceof view.KeyboardEvent && event.repeat) return;
      if (event instanceof view.SubmitEvent && event.submitter && event.submitter !== current.controls.send) return;

      notifiedThisTurn = true;
      queueMicrotask(() => { notifiedThisTurn = false; });
      onAttempt();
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
      attributes: true,
      attributeFilter: ['data-lovconf-fixture', 'data-lovconf-composer', 'data-lovconf-send', 'contenteditable', 'type', 'form', 'disabled', 'id'],
    });
    for (const type of ['click', 'keydown', 'submit']) view.addEventListener(type, onSend, options);
    for (const type of ['input', 'compositionstart', 'compositionend']) view.addEventListener(type, onEdit, options);
    view.addEventListener('popstate', onRoute, options);
    view.addEventListener('hashchange', onRoute, options);
    view.navigation?.addEventListener('currententrychange', onRoute, options);

    function unbind(): void {
      if (cleanup !== unbind) return;
      controller.abort();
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

      revision += 1;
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
