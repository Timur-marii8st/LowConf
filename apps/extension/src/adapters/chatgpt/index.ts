import type { Result } from '@lovconf/contracts';
import type { Adapter, CreateAdapter, Snapshot } from '../../ports';

const formSelector = 'form[data-lovconf-chatgpt-fixture]';
const composerSelector = 'textarea[data-lovconf-chatgpt-composer]';
const sendSelector = 'button[data-lovconf-chatgpt-send]';
const fixtureSelectors = `${formSelector}, ${composerSelector}, ${sendSelector}`;
const markerAttributes = [
  'data-lovconf-chatgpt-fixture', 'data-lovconf-chatgpt-composer', 'data-lovconf-chatgpt-send',
];
const attemptEvents = ['click', 'keydown', 'submit'];

interface Controls {
  form: HTMLFormElement;
  composer: HTMLTextAreaElement;
  send: HTMLButtonElement;
}

interface Observed {
  controls: Controls | undefined;
  text: string | undefined;
  url: string;
}

const unavailable = { ok: false, code: 'ADAPTER_UNAVAILABLE' } as const;
const stale = { ok: false, code: 'STALE' } as const;
const commitFailed = { ok: false, code: 'COMMIT_FAILED' } as const;
const maskError = { ok: false, code: 'MASK_ERROR' } as const;

// UNVERIFIED: wire a live profile only after its DOM and send paths have been validated.
export const createAdapter: CreateAdapter = () => ({
  provider: 'chatgpt',
  isReady: () => false,
  read: () => unavailable,
  bind: () => () => {},
  replace: () => unavailable,
  commit: () => unavailable,
});

function findControls(document: Document): Controls | undefined {
  const forms = document.querySelectorAll<HTMLFormElement>(formSelector);
  const composers = document.querySelectorAll<HTMLTextAreaElement>(composerSelector);
  const buttons = document.querySelectorAll<HTMLButtonElement>(sendSelector);
  if (forms.length !== 1 || composers.length !== 1 || buttons.length !== 1) return;

  const form = forms[0];
  const composer = composers[0];
  const send = buttons[0];
  if (!form || !composer || !send || !form.contains(composer) || !form.contains(send)) return;
  if (composer.form !== form || send.form !== form || send.type !== 'submit') return;
  if (composer.readOnly || composer.matches(':disabled') || send.matches(':disabled')) return;
  return { form, composer, send };
}

function affectsControls(records: readonly MutationRecord[], controls: Controls): boolean {
  const elements = [controls.form, controls.composer, controls.send];
  return records.some((record) => {
    if (record.type === 'attributes') {
      if (record.attributeName && markerAttributes.includes(record.attributeName)) return true;
      return elements.some((element) => record.target === element) ||
        (record.target.nodeName === 'FIELDSET' && record.target.contains(controls.composer)) ||
        (record.target.nodeName === 'FIELDSET' && record.target.contains(controls.send));
    }
    return [...record.addedNodes, ...record.removedNodes].some((node) => {
      if (elements.some((element) => node.contains(element))) return true;
      if (node.nodeType !== 1) return false;
      const element = node as Element;
      return element.matches(fixtureSelectors) || element.querySelector(fixtureSelectors) !== null;
    });
  });
}

/** Test-only seam for the documented synthetic form. */
export function createChatGptAdapterForDocument(document: Document): Adapter {
  const view = document.defaultView;
  if (!view) return createAdapter();
  const browser = view;

  let revision = 0;
  let attemptRevision: number | undefined;
  let usedRevision: number | undefined;
  let composing: Element | undefined;
  let notifyingAttempt = false;
  let applyingReplacement = false;
  let replaying = false;
  let session: {
    observer: MutationObserver;
    onInvalidate: () => void;
    dispose: () => void;
    failedCapture: boolean;
  } | undefined;
  let observed: Observed = { controls: undefined, text: undefined, url: document.URL };

  function synchronize(force = false, delivered: readonly MutationRecord[] = []): Observed {
    const records = [...delivered, ...(session?.observer.takeRecords() ?? [])];
    const controls = session && !session.failedCapture ? findControls(document) : undefined;
    const next = { controls, text: controls?.composer.value, url: document.URL };
    const previous = observed;
    if (composing !== controls?.composer) composing = undefined;
    observed = next;
    if (
      force || next.url !== previous.url || next.text !== previous.text ||
      controls?.form !== previous.controls?.form || controls?.composer !== previous.controls?.composer ||
      controls?.send !== previous.controls?.send ||
      (previous.controls && affectsControls(records, previous.controls))
    ) {
      revision += 1;
      attemptRevision = undefined;
      session?.onInvalidate();
    }
    return observed;
  }

  function read(): Result<Snapshot> {
    const state = synchronize();
    return state.text === undefined ? unavailable : { ok: true, value: { text: state.text, revision } };
  }

  function verify(expected: Snapshot): Result<Controls> {
    const state = synchronize();
    if (!state.controls) return unavailable;
    if (expected.revision !== revision || expected.text !== state.text) return stale;
    return { ok: true, value: state.controls };
  }

  function formForEvent(event: Event): Element | null {
    if (!(event.target instanceof browser.Element)) return null;
    const target = event.target;
    if (event.type === 'submit') return target.matches(formSelector) ? target : null;
    if (event.type === 'click') return target.closest(sendSelector)?.closest(formSelector) ?? null;
    if (
      event instanceof browser.KeyboardEvent && event.key === 'Enter' && !event.shiftKey &&
      !event.isComposing && event.keyCode !== 229 && composing !== target && target.matches(composerSelector)
    ) return target.closest(formSelector);
    return null;
  }

  function stop(event: Event): void {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function bind(onAttempt: () => void, onInvalidate: () => void): () => void {
    session?.dispose();
    const listeners = new browser.AbortController();
    const listenerOptions = { capture: true, signal: listeners.signal };
    const observer = new browser.MutationObserver((records) => synchronize(false, records));
    const active = { observer, onInvalidate, dispose, failedCapture: false };
    let pendingSubmit: { revision: number; timer: number } | undefined;
    session = active;
    const controls = findControls(document);
    observed = { controls, text: controls?.composer.value, url: document.URL };
    revision += 1;

    function dispose(): void {
      if (session !== active) return;
      listeners.abort();
      observer.disconnect();
      if (pendingSubmit) browser.clearTimeout(pendingSubmit.timer);
      pendingSubmit = undefined;
      session = undefined;
      composing = undefined;
      attemptRevision = undefined;
      observed = { controls: undefined, text: undefined, url: document.URL };
      revision += 1;
    }

    function capture(event: Event): void {
      if (replaying) return;
      const form = formForEvent(event);
      if (!form) return;
      stop(event);
      if (!event.cancelable) active.failedCapture = true;
      const { controls: current, text } = synchronize();
      if (session !== active || !current || current.form !== form || text === undefined) return;
      if (composing || applyingReplacement || notifyingAttempt || usedRevision === revision) return;
      if (event instanceof browser.KeyboardEvent && event.repeat) return;
      if (event instanceof browser.SubmitEvent && event.submitter && event.submitter !== current.send) return;
      if (pendingSubmit) {
        if (pendingSubmit.revision === revision) return;
        browser.clearTimeout(pendingSubmit.timer);
        pendingSubmit = undefined;
      }
      if (event.type !== 'submit') {
        notifyAttempt();
        return;
      }

      // The form cannot submit again while the browser is still firing this submit event.
      const expected = { text, revision };
      const timer = browser.setTimeout(() => {
        pendingSubmit = undefined;
        if (session !== active || !verify(expected).ok || session !== active) return;
        if (composing || applyingReplacement || notifyingAttempt || usedRevision === revision) return;
        notifyAttempt();
      });
      pendingSubmit = { revision, timer };
    }

    function notifyAttempt(): void {
      attemptRevision = revision;
      notifyingAttempt = true;
      try {
        onAttempt();
      } finally {
        notifyingAttempt = false;
      }
    }

    function onEdit(event: Event): void {
      if (!(event.target instanceof browser.Element) || !event.target.matches(composerSelector)) return;
      if (event.type === 'compositionstart' && event.target === findControls(document)?.composer) composing = event.target;
      if (event.type === 'compositionend' && event.target === composing) composing = undefined;
      // Blurring a dirty textarea can fire change after input has already recorded its value.
      synchronize(event.type !== 'change');
    }

    for (const type of attemptEvents) browser.addEventListener(type, capture, listenerOptions);
    for (const type of ['input', 'change', 'compositionstart', 'compositionend']) {
      browser.addEventListener(type, onEdit, listenerOptions);
    }
    const onRouteChange = () => synchronize(true);
    browser.addEventListener('popstate', onRouteChange, listenerOptions);
    browser.addEventListener('hashchange', onRouteChange, listenerOptions);
    browser.navigation?.addEventListener('currententrychange', onRouteChange, listenerOptions);
    observer.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['id', 'form', 'type', 'readonly', 'disabled', ...markerAttributes],
    });
    return dispose;
  }

  return {
    provider: 'chatgpt',
    isReady: () => synchronize().controls !== undefined,
    read,
    bind,
    replace(expected, text) {
      const result = verify(expected);
      if (!result.ok) return result;
      if (composing || replaying || applyingReplacement) return stale;
      const { composer, form, send } = result.value;
      const url = document.URL;
      const setter = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, 'value')?.set;
      if (!setter) return maskError;
      applyingReplacement = true;
      try {
        setter.call(composer, text);
        composer.dispatchEvent(new browser.InputEvent('input', { bubbles: true, composed: true }));
        const state = synchronize();
        if (
          state.controls?.composer !== composer || state.controls.form !== form ||
          state.controls.send !== send || state.url !== url || state.text !== text
        ) return maskError;
        return { ok: true, value: { text, revision } };
      } catch {
        return maskError;
      } finally {
        applyingReplacement = false;
      }
    },
    commit(expected) {
      if (replaying || applyingReplacement) return commitFailed;
      const result = verify(expected);
      if (!result.ok) return result;
      if (composing || attemptRevision !== revision || usedRevision === revision) return stale;
      const { form, send } = result.value;
      const active = session;
      const event = new browser.MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
      const authorized = { ...expected };
      const listeners = new browser.AbortController();
      const listenerOptions = { capture: true, signal: listeners.signal };
      let clickSeen = false;
      let submitSeen = false;
      let failed = false;

      function guardReplay(candidate: Event): void {
        const eventForm = formForEvent(candidate);
        const isClick = candidate === event;
        const targetsForm = candidate.type === 'submit' && candidate.target === form;
        // The click handler may reassign the button before its native activation.
        const submitsButtonForm = candidate.type === 'submit' && candidate instanceof browser.SubmitEvent &&
          candidate.submitter === send && candidate.target === send.form;
        if (!eventForm && !isClick && !targetsForm && !submitsButtonForm) return;

        const click = isClick && !clickSeen;
        const submit = targetsForm && submitsButtonForm && clickSeen && !submitSeen;
        let allowed = false;
        try {
          if (!failed && eventForm === form && (click || submit) && session === active) {
            allowed = verify(authorized).ok && session === active;
            if (allowed) {
              clickSeen ||= click;
              submitSeen ||= submit;
            }
          }
        } finally {
          if (!allowed) {
            failed ||= click || submit;
            stop(candidate);
          }
        }
      }

      attemptRevision = undefined;
      usedRevision = revision;
      replaying = true;
      try {
        // Native activation follows the click listeners and can outlive a reentrant unbind.
        for (const type of attemptEvents) browser.addEventListener(type, guardReplay, listenerOptions);
        send.dispatchEvent(event);
        if (!submitSeen || failed) return commitFailed;
        return { ok: true, value: 'DISPATCHED' };
      } catch {
        return commitFailed;
      } finally {
        listeners.abort();
        replaying = false;
      }
    },
  };
}
