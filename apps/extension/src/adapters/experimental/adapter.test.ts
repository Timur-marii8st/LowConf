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

function mountAdopted(provider: ProviderId, adapter?: Adapter) {
  const page = mount(provider, adapter);
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const source = frame.contentDocument!;
  source.body.innerHTML = pages[provider];
  const form = source.querySelector('form')!;
  const composer = form.querySelector<HTMLElement>('.ProseMirror')!;
  const send = form.querySelector('button')!;
  page.form.replaceWith(form);
  form.addEventListener('submit', page.submitted);
  send.addEventListener('click', page.clicked);
  const realm = source.defaultView!;
  const enter = (options?: KeyboardEventInit) => composer.dispatchEvent(new realm.KeyboardEvent('keydown', {
    bubbles: true, cancelable: true, key: 'Enter', ...options,
  }));
  return { ...page, form, composer, send, realm, enter };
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

  it('skips document searches and draft reads across streamed updates, then verifies on commit', async () => {
    const { composer, adapter, enter, invalidate } = mount(provider);
    enter();
    const snapshot = read(adapter);
    const draft = composer.querySelector('p')!.firstChild as Text;
    const searches = vi.spyOn(document, 'querySelectorAll');
    const reads = vi.spyOn(draft, 'data', 'get');
    const stream = document.createElement('article');
    const token = document.createTextNode('');
    stream.append(token);
    document.body.prepend(stream);
    for (let i = 0; i < 100; i++) {
      token.data = String(i);
      stream.classList.toggle('streaming');
      stream.append(document.createElement('span'));
      await Promise.resolve();
    }
    expect(searches.mock.calls.length).toBe(0);
    expect(reads.mock.calls.length).toBe(0);
    expect(invalidate).not.toHaveBeenCalled();
    expect(adapter.commit(snapshot).ok).toBe(true);
    expect(searches.mock.calls.length).toBeGreaterThan(0);
    expect(reads.mock.calls.length).toBeGreaterThan(0);
  });

  it('observes nested duplicates, selector changes and recovery without a foreground read', async () => {
    const { adapter, enter, invalidate, form } = mount(provider);
    enter();
    const snapshot = read(adapter);
    const wrapper = document.createElement('section');
    wrapper.append(form.cloneNode(true));
    document.body.prepend(wrapper);
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalledTimes(1);
    wrapper.remove();
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalledTimes(2);
    const second = document.createElement('button');
    second.type = 'button';
    form.querySelector('button')!.after(second);
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalledTimes(2);
    second.dataset.testid = 'send-button';
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalledTimes(3);
    second.removeAttribute('data-testid');
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalledTimes(4);
    expect(adapter.commit(snapshot).ok).toBe(false);
  });

  it.each(['insert', 'attribute'])('revokes approval for a duplicate adopted from an iframe via %s', async change => {
    const { adapter, enter, invalidate, send, clicked } = mount(provider);
    enter();
    const snapshot = read(adapter);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const duplicate = frame.contentDocument!.createElement('button');
    duplicate.type = 'button';
    if (change === 'insert') duplicate.dataset.testid = 'send-button';
    send.after(duplicate);
    await Promise.resolve();
    if (change === 'attribute') {
      expect(invalidate).not.toHaveBeenCalled();
      duplicate.dataset.testid = 'send-button';
      await Promise.resolve();
    }
    expect(invalidate).toHaveBeenCalledTimes(1);
    duplicate.remove();
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(adapter.commit(snapshot)).toEqual({ ok: false, code: 'STALE' });
    expect(clicked).not.toHaveBeenCalled();
  });

  it('intercepts adopted controls and foreign events without trusting synthetic attempts', () => {
    vi.useFakeTimers();
    const { send, form, realm, enter, clicked, submitted, attempt } =
      mountAdopted(provider, createExperimentalAdapter(provider));
    expect(enter()).toBe(false);
    send.querySelector('span')!.dispatchEvent(new realm.MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(form.dispatchEvent(new realm.SubmitEvent('submit', {
      bubbles: true, cancelable: true, submitter: send,
    }))).toBe(false);
    vi.runAllTimers();
    expect(attempt).not.toHaveBeenCalled();
    expect(clicked).not.toHaveBeenCalled();
    expect(submitted).not.toHaveBeenCalled();
  });

  it('checks composition, edits, repeat and submitter on an adopted form before replay', () => {
    vi.useFakeTimers();
    const { adapter, composer, send, form, realm, enter, attempt, submitted } = mountAdopted(provider);
    expect(adapter.isReady()).toBe(true);
    composer.dispatchEvent(new realm.CompositionEvent('compositionstart', { bubbles: true }));
    expect(enter()).toBe(true);
    composer.dispatchEvent(new realm.CompositionEvent('compositionend', { bubbles: true }));
    expect(enter({ shiftKey: true })).toBe(true);
    expect(enter({ repeat: true })).toBe(false);
    expect(form.dispatchEvent(new realm.SubmitEvent('submit', {
      bubbles: true, cancelable: true, submitter: document.createElement('button'),
    }))).toBe(false);
    vi.runAllTimers();
    expect(attempt).not.toHaveBeenCalled();
    expect(enter()).toBe(false);
    const before = read(adapter);
    composer.dispatchEvent(new realm.InputEvent('input', { bubbles: true }));
    expect(adapter.commit(before)).toEqual({ ok: false, code: 'STALE' });
    form.requestSubmit(send);
    vi.runAllTimers();
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(submitted).not.toHaveBeenCalled();
    expect(adapter.commit(read(adapter)).ok).toBe(true);
    expect(submitted).toHaveBeenCalledOnce();
  });

  it('tracks adopted line breaks and rejects lookalikes outside the HTML namespace', () => {
    const { composer, adapter, realm, enter } = mountAdopted(provider);
    const br = realm.document.createElement('br');
    composer.querySelector('p')!.append(br);
    expect(enter()).toBe(false);
    const before = read(adapter);
    br.className = 'ProseMirror-trailingBreak';
    br.className = '';
    expect(adapter.commit(before)).toEqual({ ok: false, code: 'STALE' });
    br.replaceWith(realm.document.createElementNS('http://www.w3.org/2000/svg', 'br'));
    expect(adapter.isReady()).toBe(false);
    expect(enter()).toBe(false);
  });

  it('rechecks indirect visibility and detects edits restored within a batch', async () => {
    const { adapter, enter, composer, send, invalidate } = mount(provider);
    enter();
    const snapshot = read(adapter);
    const sibling = document.createElement('aside');
    document.body.prepend(sibling);
    send.checkVisibility = () => !sibling.hidden;
    sibling.hidden = true;
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalledTimes(1);
    sibling.hidden = false;
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalledTimes(2);
    const draft = composer.querySelector('p')!.firstChild!;
    draft.nodeValue = 'another';
    draft.nodeValue = snapshot.text;
    await Promise.resolve();
    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(adapter.commit(snapshot).ok).toBe(false);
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

it('observes controls activated by an ancestor attribute on a different form', async () => {
  const { invalidate, form } = mount('chatgpt');
  const copy = form.cloneNode(true) as HTMLFormElement;
  copy.removeAttribute('data-chatgpt-composer');
  document.body.append(copy);
  await Promise.resolve();
  expect(invalidate).not.toHaveBeenCalled();
  copy.setAttribute('data-chatgpt-composer', '');
  await Promise.resolve();
  expect(invalidate).toHaveBeenCalledTimes(1);
  copy.removeAttribute('data-chatgpt-composer');
  await Promise.resolve();
  expect(invalidate).toHaveBeenCalledTimes(2);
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

it.each([
  '<section><textarea id="chat-input"></textarea></section><aside><button aria-label="Send"></button></aside>',
  '<form><textarea id="chat-input"></textarea><a data-testid="send-button" href="#"></a></form>',
  '<form><textarea id="chat-input" form="other"></textarea><button type="submit"></button></form><form id="other"></form>',
  '<form><textarea id="chat-input" readonly></textarea><button type="submit"></button></form>',
])('does not pair unrelated, linked or readonly controls %#', markup => {
  document.body.innerHTML = markup;
  const adapter = createDomAdapter('deepseek', () => true);
  unbind = adapter.bind(vi.fn(), vi.fn());
  expect(adapter.isReady()).toBe(false);
});

it.each(['deepseek', 'chatgpt'] as const)('keeps cancelling known %s controls after the editor disappears', async provider => {
  const name = provider === 'deepseek' ? 'chat-input' : 'mobile-composer-prompt';
  document.body.innerHTML = `<form><textarea id="${name}"></textarea><button type="submit"><span></span></button></form>`;
  const adapter = createDomAdapter(provider, () => true);
  const attempt = vi.fn();
  unbind = adapter.bind(attempt, vi.fn());
  expect(adapter.isReady()).toBe(true);
  document.querySelector('textarea')!.remove();
  await Promise.resolve();
  expect(adapter.isReady()).toBe(false);
  const options = { bubbles: true, cancelable: true };
  expect(document.querySelector('span')!.dispatchEvent(new MouseEvent('click', options))).toBe(false);
  expect(document.querySelector('form')!.dispatchEvent(new Event('submit', options))).toBe(false);
  expect(attempt).not.toHaveBeenCalled();
});

it('checks textarea value, staleness and replacement readback on a form-free Qwen composer', () => {
  document.body.innerHTML = '<div class="message-input-container-area"><textarea class="message-input-textarea"></textarea><button class="send-button"></button></div>';
  const adapter = createDomAdapter('qwen', () => true);
  unbind = adapter.bind(vi.fn(), vi.fn());
  const editor = document.querySelector('textarea')!;
  editor.value = 'alpha\nbeta';
  const snapshot = adapter.read();
  if (!snapshot.ok) throw new Error();
  expect(snapshot.value.text === editor.value).toBe(true);
  editor.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' }));
  editor.value = 'other';
  expect(adapter.commit(snapshot.value).ok).toBe(false);
  const next = adapter.read();
  if (!next.ok) throw new Error();
  const onInput = vi.fn();
  editor.addEventListener('input', onInput);
  expect(adapter.replace(next.value, 'masked').ok).toBe(true);
  expect(onInput).toHaveBeenCalledOnce();
  expect(editor.value === 'masked').toBe(true);
});
