// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { Adapter, Snapshot } from '../../ports';
import { createAdapter, createChatGptAdapterForDocument } from './index';

const initial = 'Синтетический запрос';

let form: HTMLFormElement;
let composer: HTMLTextAreaElement;
let send: HTMLButtonElement;
let adapter: Adapter;
let cleanup: (() => void) | undefined;
let attempts: Mock<() => void>;
let invalidations: Mock<() => void>;
let submitted: string[];

function bind(onAttempt: () => void = attempts): void {
  cleanup = adapter.bind(onAttempt, invalidations);
}

function snapshot(): Snapshot {
  const result = adapter.read();
  if (!result.ok) throw new Error(result.code);
  return result.value;
}

function enter(options: KeyboardEventInit = {}, keyCode?: number): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', ...options });
  if (keyCode !== undefined) Object.defineProperty(event, 'keyCode', { value: keyCode });
  composer.dispatchEvent(event);
  return event;
}

function click(target: Element = send): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function edit(text: string): void {
  composer.value = text;
  composer.dispatchEvent(new Event('input', { bubbles: true }));
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve));
}

beforeEach(() => {
  history.replaceState(null, '', '/');
  form = document.createElement('form');
  form.setAttribute('data-lovconf-chatgpt-fixture', '');
  composer = document.createElement('textarea');
  composer.setAttribute('data-lovconf-chatgpt-composer', '');
  composer.value = initial;
  send = document.createElement('button');
  send.type = 'submit';
  send.setAttribute('data-lovconf-chatgpt-send', '');
  send.append(document.createElement('span'));
  form.append(composer, send);
  document.body.replaceChildren(form);
  attempts = vi.fn();
  invalidations = vi.fn();
  submitted = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitted.push(composer.value);
  });
  adapter = createChatGptAdapterForDocument(document);
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  document.body.replaceChildren();
});

describe('ChatGPT synthetic adapter', () => {
  it('keeps the production entry degraded without a verified live profile', () => {
    const production = createAdapter();
    const onAttempt = vi.fn();
    const unbind = production.bind(onAttempt, vi.fn());
    expect(production.provider).toBe('chatgpt');
    expect(production.isReady()).toBe(false);
    expect(production.read()).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    expect(production.commit({ text: initial, revision: 1 })).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    expect(onAttempt).not.toHaveBeenCalled();
    unbind();
  });

  it('prevents known click, Enter and submit synchronously before provider handlers', async () => {
    const submit = new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: send });
    const mouse = new MouseEvent('click', { bubbles: true, cancelable: true });
    const keyboard = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' });
    const downstream = vi.fn();
    form.addEventListener('click', downstream, true);
    form.addEventListener('keydown', downstream, true);
    form.addEventListener('submit', downstream, true);
    let activeEvent: Event | undefined;
    const observed = vi.fn<(prevented: boolean | undefined) => void>();
    bind(() => observed(activeEvent?.defaultPrevented));
    expect(adapter.isReady()).toBe(true);
    for (const [target, event] of [[send.firstElementChild ?? send, mouse], [composer, keyboard], [form, submit]] as const) {
      activeEvent = event;
      target.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    expect(observed.mock.calls).toEqual([[true], [true]]);
    await nextTask();
    expect(observed.mock.calls).toEqual([[true], [true], [true]]);
    expect(downstream).not.toHaveBeenCalled();
    expect(submitted).toEqual([]);
  });

  it('leaves Shift and IME Enter to the editor, and cancels held Enter', () => {
    bind();
    expect(enter({ shiftKey: true }).defaultPrevented).toBe(false);
    expect(enter({ isComposing: true }).defaultPrevented).toBe(false);
    expect(enter({}, 229).defaultPrevented).toBe(false);
    composer.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    expect(enter().defaultPrevented).toBe(false);
    expect(click().defaultPrevented).toBe(true);
    expect(attempts).not.toHaveBeenCalled();
    composer.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    expect(enter({ repeat: true }).defaultPrevented).toBe(true);
    expect(attempts).not.toHaveBeenCalled();
    expect(enter().defaultPrevented).toBe(true);
    expect(attempts).toHaveBeenCalledTimes(1);
  });

  it('authorizes at most one replay per cancelled revision and scopes the guard', () => {
    bind();
    const pending = snapshot();
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'STALE' });
    click();
    enter();
    const clicks = vi.fn();
    send.addEventListener('click', () => {
      clicks();
      expect(click().defaultPrevented).toBe(true);
      expect(enter().defaultPrevented).toBe(true);
      const unrelatedSubmit = new SubmitEvent('submit', { bubbles: true, cancelable: true });
      form.dispatchEvent(unrelatedSubmit);
      expect(unrelatedSubmit.defaultPrevented).toBe(true);
    });
    expect(adapter.commit(pending)).toEqual({ ok: true, value: 'DISPATCHED' });
    click();
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'STALE' });
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(attempts).toHaveBeenCalledTimes(2);
    expect(submitted).toEqual([initial]);
  });

  it('can commit synchronously from a cancelled button activation', () => {
    const replays = vi.fn();
    bind(vi.fn(() => replays(adapter.commit(snapshot()))));
    send.click();
    expect(replays).toHaveBeenCalledExactlyOnceWith({ ok: true, value: 'DISPATCHED' });
    expect(submitted).toEqual([initial]);
  });

  it('replays once after duplicate native submissions have returned', async () => {
    const replays = vi.fn();
    bind(() => replays(adapter.commit(snapshot())));
    form.requestSubmit();
    form.requestSubmit(send);
    expect(replays).not.toHaveBeenCalled();
    expect(submitted).toEqual([]);
    await nextTask();
    expect(replays).toHaveBeenCalledExactlyOnceWith({ ok: true, value: 'DISPATCHED' });
    expect(submitted).toEqual([initial]);
  });

  it('drops a deferred submit if the draft changes without an input event', async () => {
    bind();
    form.requestSubmit(send);
    composer.value = 'Изменено до вызова проверки';
    await nextTask();
    expect(attempts).not.toHaveBeenCalled();
    expect(submitted).toEqual([]);
    form.requestSubmit(send);
    await nextTask();
    expect(attempts).toHaveBeenCalledTimes(1);
  });

  it('drops a deferred submit if the adapter is rebound before notification', async () => {
    const previousAttempt = vi.fn();
    bind(previousAttempt);
    form.requestSubmit(send);
    bind();
    await nextTask();
    expect(previousAttempt).not.toHaveBeenCalled();
    expect(attempts).not.toHaveBeenCalled();
    expect(submitted).toEqual([]);
  });

  it('preserves a captured Enter when blur emits change with the already observed value', () => {
    bind(() => composer.dispatchEvent(new Event('change', { bubbles: true })));
    edit('Ввод перед Enter');
    const pending = snapshot();
    enter();
    expect(snapshot()).toEqual(pending);
    expect(invalidations).toHaveBeenCalledTimes(1);
    expect(adapter.commit(pending)).toEqual({ ok: true, value: 'DISPATCHED' });
  });

  it('invalidates a changed value first observed through change', () => {
    bind();
    click();
    const pending = snapshot();
    composer.value = 'Изменено без input';
    composer.dispatchEvent(new Event('change', { bubbles: true }));
    expect(invalidations).toHaveBeenCalledTimes(1);
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'STALE' });
  });

  it('lets only one submit reach the provider during a replay', () => {
    bind();
    click();
    send.addEventListener('click', () => {
      form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: send }));
    });
    expect(adapter.commit(snapshot())).toEqual({ ok: true, value: 'DISPATCHED' });
    expect(submitted).toEqual([initial]);
  });

  it('blocks the native follow-up submit if the replay click handler changes the draft', () => {
    bind();
    click();
    const pending = snapshot();
    send.addEventListener('click', () => { composer.value = 'Изменено в обработчике'; });
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'COMMIT_FAILED' });
    expect(submitted).toEqual([]);
  });

  it('blocks the native follow-up submit when the replay click handler edits and unbinds', () => {
    bind();
    click();
    const pending = snapshot();
    send.addEventListener('click', () => {
      composer.value = 'Изменено перед unbind';
      cleanup?.();
    });
    const result = adapter.commit(pending);
    expect(submitted).toEqual([]);
    expect(result).toEqual({ ok: false, code: 'COMMIT_FAILED' });
    expect(adapter.isReady()).toBe(false);
    expect(enter().defaultPrevented).toBe(false);
  });

  it('fails commit if the replay click is cancelled before a submit', () => {
    bind();
    click();
    send.addEventListener('click', (event) => { event.preventDefault(); });
    expect(adapter.commit(snapshot())).toEqual({ ok: false, code: 'COMMIT_FAILED' });
    expect(submitted).toEqual([]);
  });

  it('ignores a submit on an unrelated form with the replay button as submitter', () => {
    const unrelated = document.createElement('form');
    const otherSubmits = vi.fn();
    unrelated.addEventListener('submit', otherSubmits);
    document.body.append(unrelated);
    bind();
    click();
    send.addEventListener('click', () => {
      unrelated.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: send }));
    });
    expect(adapter.commit(snapshot())).toEqual({ ok: true, value: 'DISPATCHED' });
    expect(otherSubmits).toHaveBeenCalledTimes(1);
    expect(submitted).toEqual([initial]);
  });

  it('blocks native activation if the replay click handler reassigns the button to a different form', () => {
    const unrelated = document.createElement('form');
    unrelated.id = 'other-form';
    const otherSubmits = vi.fn((event: SubmitEvent) => { event.preventDefault(); });
    unrelated.addEventListener('submit', otherSubmits);
    document.body.append(unrelated);
    bind();
    click();
    send.addEventListener('click', () => { send.setAttribute('form', unrelated.id); });
    expect(adapter.commit(snapshot())).toEqual({ ok: false, code: 'COMMIT_FAILED' });
    expect(otherSubmits).not.toHaveBeenCalled();
    expect(submitted).toEqual([]);
  });

  it('invalidates edits even if the draft returns to its old text', () => {
    bind();
    click();
    const pending = snapshot();
    edit('Другая строка');
    edit(initial);
    expect(invalidations).toHaveBeenCalledTimes(2);
    expect(snapshot().revision).toBeGreaterThan(pending.revision);
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'STALE' });
    expect(adapter.replace(pending, 'Подстановка')).toEqual({ ok: false, code: 'STALE' });
    click();
    const current = snapshot();
    composer.value = 'Без input event';
    expect(adapter.commit(current)).toEqual({ ok: false, code: 'STALE' });
    expect(submitted).toEqual([]);
  });

  it('rejects rapid removal and reinsertion of the same composer', () => {
    bind();
    click();
    const pending = snapshot();
    composer.remove();
    form.prepend(composer);
    expect(adapter.isReady()).toBe(true);
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'STALE' });
    expect(invalidations).toHaveBeenCalledTimes(1);
  });

  it('fails closed across ambiguous controls and observes readiness changes', async () => {
    bind();
    click();
    const pending = snapshot();
    const extra = composer.cloneNode() as HTMLTextAreaElement;
    form.append(extra);
    await Promise.resolve();
    expect(invalidations).toHaveBeenCalledTimes(1);
    expect(adapter.isReady()).toBe(false);
    expect(click().defaultPrevented).toBe(true);
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    expect(attempts).toHaveBeenCalledTimes(1);
    extra.remove();
    expect(adapter.isReady()).toBe(true);
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'STALE' });
    expect(submitted).toEqual([]);
  });

  it('does not claim readiness when a recognized event cannot be cancelled', () => {
    bind();
    const downstream = vi.fn();
    form.addEventListener('keydown', downstream);
    const event = enter({ cancelable: false });
    expect(event.defaultPrevented).toBe(false);
    expect(downstream).not.toHaveBeenCalled();
    expect(adapter.isReady()).toBe(false);
    expect(attempts).not.toHaveBeenCalled();
    expect(invalidations).toHaveBeenCalledTimes(1);
  });

  it('invalidates SPA navigation and cleans up listeners and observer idempotently', async () => {
    bind();
    click();
    const pending = snapshot();
    history.pushState(null, '', '/synthetic-chat');
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'STALE' });
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(invalidations).toHaveBeenCalledTimes(2);
    cleanup?.();
    cleanup?.();
    expect(adapter.isReady()).toBe(false);
    expect(enter().defaultPrevented).toBe(false);
    edit('После unbind');
    form.remove();
    window.dispatchEvent(new PopStateEvent('popstate'));
    await Promise.resolve();
    expect(attempts).toHaveBeenCalledTimes(1);
    expect(invalidations).toHaveBeenCalledTimes(2);
  });

  it('replaces with exact readback and requires a fresh attempt before dispatch', () => {
    bind();
    click();
    const pending = snapshot();
    composer.addEventListener('input', () => { form.requestSubmit(send); }, { once: true });
    const result = adapter.replace(pending, 'Безопасный предварительный текст');
    expect(result).toEqual({ ok: true, value: snapshot() });
    expect(composer.value).toBe('Безопасный предварительный текст');
    expect(snapshot().revision).toBeGreaterThan(pending.revision);
    expect(adapter.commit(snapshot())).toEqual({ ok: false, code: 'STALE' });
    expect(attempts).toHaveBeenCalledTimes(1);
    expect(submitted).toEqual([]);
    click();
    expect(adapter.commit(snapshot())).toEqual({ ok: true, value: 'DISPATCHED' });
    expect(submitted).toEqual(['Безопасный предварительный текст']);
  });

  it('reports an error when the replacement readback differs', () => {
    bind();
    click();
    const pending = snapshot();
    composer.addEventListener('input', () => { composer.value = initial; });
    expect(adapter.replace(pending, 'Подстановка')).toEqual({ ok: false, code: 'MASK_ERROR' });
    expect(adapter.commit(pending)).toEqual({ ok: false, code: 'STALE' });
    expect(submitted).toEqual([]);
  });

  it('reports an error when replacement changes the active send control', () => {
    bind();
    click();
    const pending = snapshot();
    composer.addEventListener('input', () => { send.replaceWith(send.cloneNode(true)); });
    expect(adapter.replace(pending, 'Подстановка')).toEqual({ ok: false, code: 'MASK_ERROR' });
    expect(submitted).toEqual([]);
  });
});
