// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderId } from '@lovconf/contracts';
import type { Adapter, Snapshot } from '../../ports';
import { createDomAdapter } from './adapter';
import { createExperimentalAdapter } from './index';

const editor = '<div class="ProseMirror" role="textbox" contenteditable="true"><p>sample</p></div>';
const pages = {
  chatgpt: `<form data-chatgpt-composer>${editor}<button type="submit"><span>Send</span></button></form>`,
  claude: `<form><fieldset>${editor}<button type="submit" aria-label="Send message"><span>Send</span></button></fieldset></form>`,
};
let unbind: (() => void) | undefined;

afterEach(() => {
  unbind?.();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function read(adapter: Adapter): Snapshot {
  const snapshot = adapter.read();
  if (!snapshot.ok) throw new Error(snapshot.code);
  return snapshot.value;
}

function mount(provider: ProviderId, adapter = createDomAdapter(provider, () => true)) {
  document.body.innerHTML = pages[provider];
  const composer = document.querySelector<HTMLElement>('.ProseMirror')!;
  const send = document.querySelector('button')!;
  const form = document.querySelector('form')!;
  const attempt = vi.fn();
  const invalidate = vi.fn();
  const submitted = vi.fn((e: Event) => e.preventDefault());
  const clicked = vi.fn();
  const enter = (options?: KeyboardEventInit) => composer.dispatchEvent(new KeyboardEvent('keydown', {
    bubbles: true, cancelable: true, key: 'Enter', ...options,
  }));
  form.addEventListener('submit', submitted);
  send.addEventListener('click', clicked);
  unbind = adapter.bind(attempt, invalidate);
  return { adapter, composer, form, send, enter, attempt, invalidate, clicked, submitted };
}

describe.each(['chatgpt', 'claude'] as const)('%s', provider => {
  it('cancels the original click in capture and replays one activation after the asynchronous check', async () => {
    const { send, adapter, clicked, submitted, attempt, enter } = mount(provider);
    const original = new MouseEvent('click', { bubbles: true, cancelable: true });
    attempt.mockImplementation(() => expect(original.defaultPrevented).toBe(true));
    send.querySelector('span')!.dispatchEvent(original);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(clicked).not.toHaveBeenCalled();
    expect(submitted).not.toHaveBeenCalled();
    const snapshot = read(adapter);
    await Promise.resolve();
    expect(adapter.commit(snapshot)).toEqual({ ok: true, value: 'DISPATCHED' });
    expect(adapter.commit(snapshot).ok).toBe(false);
    expect(enter()).toBe(false);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(submitted).toHaveBeenCalledTimes(1);
  });

  it('requires an intercepted attempt and exact text and revision', () => {
    const { adapter, enter, clicked } = mount(provider);
    const snapshot = read(adapter);
    expect(adapter.commit(snapshot).ok).toBe(false);
    expect(enter()).toBe(false);
    expect(adapter.commit({ ...snapshot, text: 'other' }).ok).toBe(false);
    expect(adapter.replace({ ...snapshot, revision: snapshot.revision + 1 }, 'other').ok).toBe(false);
    expect(clicked).not.toHaveBeenCalled();
  });

  it('does not trust a page script to initiate an attempt', () => {
    vi.useFakeTimers();
    const { enter, send, form, clicked, submitted, attempt } = mount(provider, createExperimentalAdapter(provider));
    expect(enter()).toBe(false);
    send.click();
    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: send }));
    form.requestSubmit(send); // isTrusted on its own does not indicate user activation
    vi.runAllTimers();
    expect(attempt).not.toHaveBeenCalled();
    expect(clicked).not.toHaveBeenCalled();
    expect(submitted).not.toHaveBeenCalled();
  });

  it('leaves Shift+Enter, IME and unrelated events alone, suppresses repeated Enter', () => {
    const { enter, composer, attempt } = mount(provider);
    expect(enter({ shiftKey: true })).toBe(true);
    expect(enter({ isComposing: true })).toBe(true);
    expect(enter({ keyCode: 229 })).toBe(true);
    composer.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    expect(enter()).toBe(true);
    composer.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    expect(enter({ repeat: true })).toBe(false);
    const other = document.createElement('button');
    document.body.append(other);
    expect(other.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))).toBe(true);
    expect(attempt).not.toHaveBeenCalled();
    expect(enter()).toBe(false);
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it('defers direct submit, deduplicates and discards a pending submit after edit', () => {
    vi.useFakeTimers();
    const { adapter, attempt, form, send, submitted, composer } = mount(provider);
    form.requestSubmit(send);
    composer.textContent = 'different';
    vi.runAllTimers();
    expect(attempt).not.toHaveBeenCalled();
    form.requestSubmit(send);
    form.requestSubmit(send);
    expect(attempt).not.toHaveBeenCalled();
    expect(submitted).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(adapter.commit(read(adapter)).ok).toBe(true);
    expect(submitted).toHaveBeenCalledTimes(1);
  });

  it('detects an edit and restoration, a replaced button and a route change before replay', () => {
    const { adapter, composer, send, enter, submitted } = mount(provider);
    enter();
    const initial = read(adapter);
    const text = composer.querySelector('p')!.firstChild!;
    text.nodeValue = 'another';
    text.nodeValue = initial.text;
    expect(adapter.commit(initial).ok).toBe(false);
    enter();
    const next = read(adapter);
    send.replaceWith(send.cloneNode(true));
    expect(adapter.commit(next).ok).toBe(false);
    enter();
    const last = read(adapter);
    history.pushState(null, '', '/chat/' + last.revision + location.pathname);
    expect(adapter.commit(last).ok).toBe(false);
    expect(submitted).not.toHaveBeenCalled();
  });

  it('degrades on missing, duplicate, unavailable or unsupported controls and still cancels recognized paths', async () => {
    const { composer, adapter, send, attempt, invalidate, enter, submitted } = mount(provider);
    const copy = composer.cloneNode(true) as HTMLElement;
    composer.after(copy);
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalled();
    expect(adapter.isReady()).toBe(false);
    expect(enter()).toBe(false);
    send.click();
    copy.remove();
    expect(adapter.isReady()).toBe(true);
    const duplicate = send.cloneNode(true) as HTMLElement;
    send.after(duplicate);
    expect(adapter.isReady()).toBe(false);
    duplicate.remove();
    send.disabled = true;
    expect(adapter.isReady()).toBe(false);
    send.disabled = false;
    composer.innerHTML = '<p><img></p>';
    expect(adapter.isReady()).toBe(false);
    send.click();
    send.remove();
    expect(enter()).toBe(false);
    expect(attempt).not.toHaveBeenCalled();
    expect(submitted).not.toHaveBeenCalled();
  });

  it('preserves empty lines and hard breaks, replaces as text, requires a fresh attempt', async () => {
    const { adapter, enter, composer, clicked, submitted } = mount(provider);
    composer.innerHTML = '<p> a<br>b</p><p><br></p><p>c<br><br class="ProseMirror-trailingBreak"></p>';
    const before = read(adapter);
    expect(before.text).toBe(' a\nb\n\nc\n');
    enter();
    const value = ' 🟢 <img>\n\nend\n';
    const input = vi.fn();
    composer.addEventListener('input', input);
    expect(adapter.replace(before, value).ok).toBe(true);
    await Promise.resolve();
    const masked = read(adapter);
    expect(masked.text).toBe(value);
    expect(masked.revision).toBeGreaterThan(before.revision);
    expect(input).toHaveBeenCalledOnce();
    expect(composer.querySelector('img')).toBeNull();
    expect(adapter.commit(masked).ok).toBe(false);
    expect(clicked).not.toHaveBeenCalled();
    expect(submitted).not.toHaveBeenCalled();
    enter();
    expect(adapter.commit(masked).ok).toBe(true);
  });

  it('does not authorize a corrupted readback or a reentrant submit during replacement', () => {
    const { enter, composer, send, adapter, submitted, attempt } = mount(provider);
    enter();
    composer.addEventListener('input', () => {
      composer.textContent = 'other';
      send.click();
    });
    expect(adapter.replace(read(adapter), 'replacement')).toEqual({ ok: false, code: 'MASK_ERROR' });
    expect(adapter.commit(read(adapter)).ok).toBe(false);
    expect(submitted).not.toHaveBeenCalled();
    expect(attempt).toHaveBeenCalledOnce();
  });

  it('rejects nested events and a stale native submit after a replay click', () => {
    const { adapter, composer, send, submitted, attempt, enter } = mount(provider);
    send.addEventListener('click', () => {
      enter();
      composer.textContent = 'changed';
    });
    enter();
    expect(adapter.commit(read(adapter)).ok).toBe(false);
    expect(attempt).toHaveBeenCalledOnce();
    expect(submitted).not.toHaveBeenCalled();
  });

  it.each(['edit', 'unbind'])('guards replay before later window capture handlers during %s', operation => {
    const { adapter, composer, send, enter } = mount(provider);
    const site = new AbortController();
    const seen: string[] = [];
    for (const type of ['click', 'keydown', 'submit']) {
      window.addEventListener(type, event => seen.push(event.type), { capture: true, signal: site.signal });
    }
    try {
      send.addEventListener('click', () => {
        if (operation === 'unbind') unbind?.();
        else composer.textContent = 'changed';
        enter();
        send.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }, { once: true });
      enter();
      expect(adapter.commit(read(adapter))).toEqual({ ok: false, code: 'COMMIT_FAILED' });
      expect(seen).toEqual(['click']);
      // Deferred listener cleanup must finish when the native activation returns.
      expect(enter()).toBe(operation === 'unbind');
    } finally {
      site.abort();
    }
  });

  it('keeps an approval valid across editor focus changes and ignores forged nested submit', () => {
    const { adapter, composer, form, send, submitted, enter } = mount(provider);
    send.addEventListener('click', () => {
      form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: send }));
    });
    enter();
    const snapshot = read(adapter);
    composer.classList.add('ProseMirror-focused');
    expect(adapter.commit(snapshot).ok).toBe(true);
    expect(submitted).toHaveBeenCalledOnce();
    expect(submitted.mock.calls[0]?.[0].isTrusted).toBe(true);
  });

  it('does not leak activation after unbinding from a click handler', () => {
    const { adapter, send, submitted, enter } = mount(provider);
    send.addEventListener('click', () => unbind?.());
    enter();
    expect(adapter.commit(read(adapter)).ok).toBe(false);
    expect(submitted).not.toHaveBeenCalled();
  });

  it('degrades on non-cancelable paths, disposes twice and removes pending listeners', () => {
    vi.useFakeTimers();
    const { adapter, form, send, attempt, enter } = mount(provider);
    form.requestSubmit(send);
    enter({ cancelable: false });
    expect(adapter.isReady()).toBe(false);
    unbind?.();
    unbind?.();
    vi.runAllTimers();
    expect(enter()).toBe(true);
    expect(attempt).not.toHaveBeenCalled();
    expect(adapter.read().ok).toBe(false);
  });
});

it('supports the earlier ChatGPT form with explicit send test id', () => {
  const { adapter, composer, form, send } = mount('chatgpt');
  composer.id = 'prompt-textarea';
  form.removeAttribute('data-chatgpt-composer');
  send.dataset.testid = 'send-button';
  expect(adapter.isReady()).toBe(true);
});

it('supports a Claude fieldset without a form and a click-only button', () => {
  const { adapter, form, send, enter, clicked } = mount('claude');
  send.type = 'button';
  form.replaceWith(form.querySelector('fieldset')!);
  enter();
  expect(adapter.commit(read(adapter)).ok).toBe(true);
  expect(clicked).toHaveBeenCalledOnce();
});
