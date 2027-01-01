import type { Result } from '@lovconf/contracts';
import type { Site, SiteAdapter } from './sites';
import type { Snapshot } from '../../ports';
import {
  type Controls, discover, isElement, isHtmlTag, isStopButton, needsRefresh, plainText, profiles,
  sameControls, touched, writeText,
} from './profile';

const unavailable = { ok: false, code: 'ADAPTER_UNAVAILABLE' } as const;
const stale = { ok: false, code: 'STALE' } as const;
const commitFailed = { ok: false, code: 'COMMIT_FAILED' } as const;
const maskError = { ok: false, code: 'MASK_ERROR' } as const;
const paths = ['click', 'keydown', 'submit'];

// Recognize foreign keyboard events for cancellation. Only trusted() authorizes an attempt.
function isKeydown(event: Event): event is KeyboardEvent {
  return event.type === 'keydown' && 'key' in event;
}

function stop(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

// Trust comes from the isolated content script. Tests supply a synthetic event predicate.
export function createDomAdapter<P extends Site>(provider: P, trusted: (event: Event) => boolean): SiteAdapter<P> {
  const profile = profiles[provider];
  let revision = 0;
  let attempt: number | undefined;
  let consumed: number | undefined;
  let composing: Element | undefined;
  let notifying = false;
  let replacing = false;
  let replay: { owner: AbortController; guard: (event: Event) => void } | undefined;
  let controls: Controls | undefined;
  // DOM replacement must not open a known path while the page is degraded.
  // Remember only node identities, never text or snapshots.
  const knownButtons = new WeakSet<Element>();
  const knownForms = new WeakSet<Element>();
  const knownEditors = new WeakSet<Element>();
  function locate() {
    const found = discover(profile);
    for (const element of found.editors) {
      knownEditors.add(element);
      const form = element.closest('form');
      if (form) knownForms.add(form);
    }
    for (const element of found.buttons) {
      knownButtons.add(element);
      const form = element.closest('form');
      if (form) knownForms.add(form);
    }
    return found;
  }
  let route = '';
  let session: {
    listeners: AbortController;
    observer: MutationObserver;
    invalidate: () => void;
    dispose: () => void;
    failed: boolean;
    discovery: ReturnType<typeof discover> | undefined;
  } | undefined;

  function synchronize(force = false, delivered: MutationRecord[] = []): Result<Snapshot> {
    const active = session;
    if (!active) return unavailable;
    const records = delivered.concat(active.observer.takeRecords());
    active.discovery = locate();
    let current = active.failed ? undefined : active.discovery.current;
    const text = current && plainText(current.composer);
    if (text === undefined) current = undefined;
    if (composing && !composing.isConnected) composing = undefined;
    if (force || document.URL !== route || !sameControls(current, controls) || (controls && touched(records, controls))) {
      route = document.URL;
      controls = current;
      attempt = undefined;
      revision++;
      active.invalidate();
    }
    return text === undefined || active !== session ? unavailable : { ok: true, value: { text, revision } };
  }

  function verify(expected: Snapshot): Result<Controls> {
    const result = synchronize();
    if (!result.ok || !controls) return unavailable;
    if (composing || result.value.text !== expected.text || revision !== expected.revision) return stale;
    return { ok: true, value: controls };
  }

  // Recognition stays independent of readiness. A duplicate or disabled control must
  // not turn a previously known path into permission to send.
  function targetOf(event: Event): Element | null {
    const target = event.target;
    if (!isElement(target)) return null;
    if (event.type === 'click') {
      const button = target.closest(profile.send) ??
        event.composedPath().find((node): node is Element => isElement(node) && knownButtons.has(node));
      return button && !isStopButton(button) ? button : null;
    }
    if (event.type === 'submit') {
      if (!isHtmlTag(target, 'form')) return null;
      if (knownForms.has(target)) return target;
      if (provider === 'chatgpt' && target.matches('[data-chatgpt-composer]')) return target;
      return target.querySelector(profile.composer) || target.querySelector(profile.send) ? target : null;
    }
    if (!isKeydown(event) || event.key !== 'Enter' || event.shiftKey ||
        event.isComposing || event.keyCode === 229) return null;
    const editor = target.closest(profile.composer) ??
      event.composedPath().find((node): node is Element => isElement(node) && knownEditors.has(node)) ?? null;
    return composing === editor ? null : editor;
  }

  function bind(onAttempt: () => void, invalidate: () => void): () => void {
    session?.dispose();
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    const observer = new MutationObserver(records => {
      if (session !== active) return;
      if (!active.discovery || document.URL !== route || (composing && !composing.isConnected) ||
          needsRefresh(profile, active.discovery, records)) synchronize(false, records);
    });
    const active: NonNullable<typeof session> = {
      listeners, observer, invalidate, dispose, failed: false, discovery: undefined,
    };
    let pending: { timer: number; revision: number } | undefined;

    function dispose(): void {
      if (session !== active) return;
      session = undefined;
      // A click can unbind before the browser runs its native submit activation.
      // Keep the original capture order until click() returns.
      if (replay?.owner !== listeners) listeners.abort();
      observer.disconnect();
      active.discovery = undefined;
      if (pending) window.clearTimeout(pending.timer);
      composing = controls = attempt = undefined;
      route = '';
      revision++;
    }

    function notify(): void {
      if (active !== session || composing || replacing || notifying || consumed === revision) return;
      attempt = revision;
      notifying = true;
      try {
        onAttempt();
      } finally {
        notifying = false;
      }
    }

    function capture(event: Event): void {
      if (replay) {
        if (replay.owner === listeners) replay.guard(event);
        return;
      }
      const target = targetOf(event);
      if (!target) return;
      stop(event);
      if (!event.defaultPrevented) active.failed = true;
      if (!synchronize().ok || !controls || active !== session || !trusted(event)) return;
      if (isKeydown(event) && event.repeat) return;
      if (event.type === 'submit' && (!('submitter' in event) ||
          (event.submitter !== null && event.submitter !== controls.send))) return;
      if (target !== controls.composer && target !== controls.send && target !== controls.form) return;
      if (pending) {
        if (pending.revision === revision) return;
        window.clearTimeout(pending.timer);
        pending = undefined;
      }
      if (event.type !== 'submit') return notify();
      // Replaying inside a native submit would suppress its default submit activation.
      const expected = revision;
      const timer = window.setTimeout(() => {
        pending = undefined;
        if (active === session && synchronize().ok && revision === expected) notify();
      });
      pending = { timer, revision };
    }

    function edit(event: Event): void {
      if (session !== active || !isElement(event.target)) return;
      const editor = event.target.closest(profile.composer);
      if (!editor) return;
      if (event.type === 'compositionstart') composing = editor;
      if (event.type === 'compositionend' && composing === editor) composing = undefined;
      synchronize(true);
    }

    function navigate(): void {
      if (session === active) synchronize(true);
    }

    session = active;
    try {
      for (const type of paths) window.addEventListener(type, capture, options);
      for (const type of ['input', 'compositionstart', 'compositionend']) window.addEventListener(type, edit, options);
      for (const type of ['hashchange', 'popstate', 'pagehide']) window.addEventListener(type, navigate, options);
      window.navigation?.addEventListener('currententrychange', navigate, options);
      observer.observe(document, {
        subtree: true, childList: true, characterData: true,
        attributeFilter: [
          'class', 'id', 'style', 'data-chatgpt-composer', 'contenteditable', 'role', 'data-testid', 'aria-label',
          'aria-disabled', 'aria-readonly', 'aria-hidden', 'inert', 'hidden', 'disabled', 'form', 'type', 'readonly',
        ],
      });
      route = document.URL;
      active.discovery = locate();
      controls = active.discovery.current;
      if (controls && plainText(controls.composer) === undefined) controls = undefined;
      revision++;
      return dispose;
    } catch {
      dispose();
      throw new Error('ADAPTER_UNAVAILABLE');
    }
  }

  function replace(expected: Snapshot, text: string): Result<Snapshot> {
    if (replacing || replay) return stale;
    const verified = verify(expected);
    if (!verified.ok) return verified;
    if (attempt !== revision || consumed === revision) return stale;
    const url = route;
    const active = session;
    attempt = undefined;
    replacing = true;
    try {
      writeText(verified.value.composer, text);
      const result = synchronize();
      if (!result.ok || result.value.text !== text || url !== route || active !== session ||
          !sameControls(verified.value, controls)) return maskError;
      return result;
    } catch {
      return maskError;
    } finally {
      replacing = false;
    }
  }

  function commit(expected: Snapshot): Result<'DISPATCHED'> {
    if (replay || replacing) return commitFailed;
    const verified = verify(expected);
    if (!verified.ok) return verified;
    if (attempt !== revision || consumed === revision) return stale;
    const { send, form } = verified.value;
    const active = session;
    if (!active) return unavailable;
    const authorized = { ...expected };
    let clicked = false;
    let submitted = false;
    let failed = false;

    function guard(event: Event): void {
      const click = event.type === 'click' && event.target === send && !event.isTrusted && !clicked;
      const activation = event.type === 'submit' && 'submitter' in event && event.submitter === send;
      const submit = activation && event.isTrusted && event.target === form && clicked && !submitted;
      if (!click && !activation && !(event.type === 'submit' && event.target === form) && !targetOf(event)) return;
      let allowed = false;
      try {
        if (!failed && (click || submit) && session === active && verify(authorized).ok && session === active) {
          allowed = true;
          clicked ||= click;
          submitted ||= submit;
        }
      } finally {
        if (!allowed) {
          failed ||= click || (activation && event.isTrusted && !submitted);
          stop(event);
        }
      }
    }

    consumed = revision;
    attempt = undefined;
    replay = { owner: active.listeners, guard };
    try {
      send.click();
      return clicked && !failed ? { ok: true, value: 'DISPATCHED' } : commitFailed;
    } catch {
      return commitFailed;
    } finally {
      replay = undefined;
      if (session !== active) active.listeners.abort();
    }
  }

  return { provider, bind, isReady: () => synchronize().ok, read: () => synchronize(), replace, commit };
}
