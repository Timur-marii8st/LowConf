// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Adapter, Snapshot } from '../../ports';
import { createAdapter, createFixtureAdapter } from './index';

let unbind: (() => void) | undefined;

afterEach(() => {
  unbind?.();
  unbind = undefined;
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
  document.body.replaceChildren();
});

function fixture() {
  document.body.innerHTML = `
    <form data-lovconf-fixture="claude">
      <div data-lovconf-composer contenteditable="plaintext-only">starting draft</div>
      <button data-lovconf-send type="submit"><span>Send</span></button>
    </form>`;
  const form = document.querySelector('form')!;
  const composer = document.querySelector<HTMLElement>('[data-lovconf-composer]')!;
  const button = form.querySelector('button')!;
  const received = vi.fn<(event: SubmitEvent) => void>((event) => { event.preventDefault(); });
  form.addEventListener('submit', received);
  return { form, composer, button, received };
}

function bind(adapter: Adapter, onAttempt = vi.fn(), onInvalidate = vi.fn()) {
  unbind = adapter.bind(onAttempt, onInvalidate);
  return { onAttempt, onInvalidate, unbind };
}

function snapshot(adapter: Adapter): Snapshot {
  const result = adapter.read();
  if (!result.ok) throw new Error(result.code);
  return result.value;
}

function enter(init?: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', ...init });
}

describe('Claude adapter', () => {
  it('keeps production degraded even in the fixture DOM', () => {
    const { button, received } = fixture();
    const adapter = createAdapter();
    const { onAttempt } = bind(adapter);
    const expected = { text: 'starting draft', revision: 1 };

    expect(adapter.provider).toBe('claude');
    expect(adapter.isReady()).toBe(false);
    expect(adapter.read()).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    expect(adapter.replace(expected, 'replacement')).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    button.click();
    expect(onAttempt).not.toHaveBeenCalled();
    expect(received).toHaveBeenCalledOnce();
  });

  it.each(['click', 'enter', 'submit'])('cancels the %s attempt before invoking the gate', (type) => {
    const { button, composer, form, received } = fixture();
    const adapter = createFixtureAdapter(document);
    const event = type === 'click'
      ? new MouseEvent('click', { bubbles: true, cancelable: true })
      : type === 'enter' ? enter() : new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: button });
    const target = type === 'click' ? button.firstElementChild! : type === 'enter' ? composer : form;
    const bubble = vi.fn();
    target.addEventListener(event.type, bubble);
    const onAttempt = vi.fn(() => {
      expect(event.defaultPrevented).toBe(true);
      expect(snapshot(adapter).text).toBe('starting draft');
    });
    bind(adapter, onAttempt);

    expect(target.dispatchEvent(event)).toBe(false);
    expect(onAttempt).toHaveBeenCalledOnce();
    expect(bubble).not.toHaveBeenCalled();
    expect(received).not.toHaveBeenCalled();
  });

  it('leaves modified Enter and IME alone and suppresses repeated Enter', () => {
    const { button, composer, received } = fixture();
    const adapter = createFixtureAdapter(document);
    const { onAttempt, onInvalidate } = bind(adapter);
    const expected = snapshot(adapter);

    for (const modifiers of [{ shiftKey: true }, { ctrlKey: true }, { isComposing: true }, { keyCode: 229 }]) {
      expect(composer.dispatchEvent(enter(modifiers))).toBe(true);
    }
    composer.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    expect(adapter.isReady()).toBe(false);
    expect(composer.dispatchEvent(enter())).toBe(true);
    button.click();
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    composer.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    expect(adapter.isReady()).toBe(true);
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(composer.dispatchEvent(enter({ repeat: true }))).toBe(false);

    expect(onInvalidate).toHaveBeenCalled();
    expect(onAttempt).not.toHaveBeenCalled();
    expect(received).not.toHaveBeenCalled();
  });

  it('coalesces duplicate attempts and only admits one native replay', async () => {
    const { button, composer, form, received } = fixture();
    const adapter = createFixtureAdapter(document);
    const { onAttempt } = bind(adapter);
    form.addEventListener('submit', () => {
      button.click();
      form.requestSubmit(button);
    }, { once: true });

    button.click();
    composer.dispatchEvent(enter());
    form.requestSubmit(button);
    expect(onAttempt).toHaveBeenCalledOnce();
    expect(received).not.toHaveBeenCalled();

    const expected = snapshot(adapter);
    expect(adapter.commit(expected)).toEqual({ ok: true, value: 'DISPATCHED' });
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(received).toHaveBeenCalledOnce();
    expect(received.mock.calls[0]?.[0].submitter).toBe(button);

    await Promise.resolve();
    button.click();
    expect(onAttempt).toHaveBeenCalledTimes(2);
    expect(received).toHaveBeenCalledOnce();
  });

  it('fails a replay without a native submit event and consumes the snapshot', () => {
    const { form, button, received } = fixture();
    const adapter = createFixtureAdapter(document);
    const { onAttempt } = bind(adapter);
    const expected = snapshot(adapter);
    const requestSubmit = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => {
      form.dispatchEvent(new SubmitEvent('submit', { cancelable: true, bubbles: true, submitter: button }));
    });

    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'COMMIT_FAILED' });
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(requestSubmit).toHaveBeenCalledOnce();
    expect(onAttempt).not.toHaveBeenCalled();
    expect(received).not.toHaveBeenCalled();
  });

  it('invalidates edits immediately, including a draft changed and restored before observer delivery', () => {
    const { composer, received } = fixture();
    const adapter = createFixtureAdapter(document);
    const { onInvalidate } = bind(adapter);
    const expected = snapshot(adapter);

    composer.firstChild!.textContent = 'different draft';
    composer.firstChild!.textContent = expected.text;

    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(adapter.replace(expected, 'replacement')).toEqual({ ok: false, code: 'STALE' });
    expect(snapshot(adapter).revision).toBeGreaterThan(expected.revision);
    expect(onInvalidate).toHaveBeenCalledOnce();
    expect(received).not.toHaveBeenCalled();
  });

  it.each([
    ['composer marker', '<div contenteditable="plaintext-only"></div>', 'data-lovconf-composer', ''],
    ['contenteditable', '<div data-lovconf-composer></div>', 'contenteditable', 'plaintext-only'],
    ['send marker', '<button type="submit"></button>', 'data-lovconf-send', ''],
    ['send type', '<button data-lovconf-send type="button"></button>', 'type', 'SUBMIT'],
    ['form marker', '<form></form>', 'data-lovconf-fixture', 'claude'],
    ['button disabled', '', 'disabled', ''],
    ['button form owner', '', 'form', 'another-form'],
  ])('invalidates a %s change restored before observer delivery', (_kind, markup, attribute, value) => {
    const { form, button, received } = fixture();
    let target: Element = button;
    if (markup) {
      document.body.insertAdjacentHTML('beforeend', markup);
      target = document.body.lastElementChild!;
      if (!target.matches('form')) form.append(target);
    }
    const adapter = createFixtureAdapter(document);
    const { onInvalidate } = bind(adapter);
    const expected = snapshot(adapter);

    const original = target.getAttribute(attribute);
    target.setAttribute(attribute, value);
    if (original === null) target.removeAttribute(attribute);
    else target.setAttribute(attribute, original);

    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(adapter.replace(expected, 'replacement')).toEqual({ ok: false, code: 'STALE' });
    expect(onInvalidate).toHaveBeenCalledOnce();
    expect(received).not.toHaveBeenCalled();
  });

  it('detects an alternate composer whose two selector attributes change in the same batch', async () => {
    const { form, received } = fixture();
    const alternate = form.appendChild(document.createElement('div'));
    const adapter = createFixtureAdapter(document);
    const { onInvalidate } = bind(adapter);
    const expected = snapshot(adapter);

    alternate.setAttribute('data-lovconf-composer', '');
    alternate.setAttribute('contenteditable', 'plaintext-only');
    alternate.removeAttribute('data-lovconf-composer');
    alternate.removeAttribute('contenteditable');
    await Promise.resolve();

    expect(onInvalidate).toHaveBeenCalledOnce();
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(received).not.toHaveBeenCalled();
  });

  it('invalidates temporary inherited disabling of the send button', () => {
    const { form, button, received } = fixture();
    const fieldset = form.appendChild(document.createElement('fieldset'));
    fieldset.append(button);
    const adapter = createFixtureAdapter(document);
    const { onInvalidate } = bind(adapter);
    const expected = snapshot(adapter);

    fieldset.disabled = true;
    fieldset.disabled = false;

    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(onInvalidate).toHaveBeenCalledOnce();
    expect(received).not.toHaveBeenCalled();
  });

  it('invalidates a temporary id collision for the explicit form owner', () => {
    const { form, button, received } = fixture();
    const alternate = document.body.insertBefore(document.createElement('div'), form);
    form.id = 'fixture-owner';
    button.setAttribute('form', form.id);
    const adapter = createFixtureAdapter(document);
    const { onInvalidate } = bind(adapter);
    const expected = snapshot(adapter);

    alternate.id = form.id;
    expect(button.form).toBeNull();
    alternate.removeAttribute('id');

    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(onInvalidate).toHaveBeenCalledOnce();
    expect(received).not.toHaveBeenCalled();
  });

  it('keeps a snapshot valid after unrelated changes to watched attributes', () => {
    const { form, received } = fixture();
    const alternate = form.appendChild(document.createElement('div'));
    const otherButton = form.appendChild(document.createElement('button'));
    const unrelated = document.body.appendChild(document.createElement('fieldset'));
    const adapter = createFixtureAdapter(document);
    const { onInvalidate } = bind(adapter);
    const expected = snapshot(adapter);

    alternate.setAttribute('contenteditable', 'plaintext-only');
    alternate.removeAttribute('contenteditable');
    otherButton.setAttribute('type', 'submit');
    otherButton.setAttribute('form', 'another-form');
    otherButton.setAttribute('disabled', '');
    unrelated.setAttribute('disabled', '');
    unrelated.setAttribute('id', 'another-form');

    expect(adapter.commit(expected)).toEqual({ ok: true, value: 'DISPATCHED' });
    expect(onInvalidate).not.toHaveBeenCalled();
    expect(received).toHaveBeenCalledOnce();
  });

  it('blocks ambiguity and invalidates a same-text replacement composer', async () => {
    const { form, composer, button, received } = fixture();
    const adapter = createFixtureAdapter(document);
    const { onAttempt, onInvalidate } = bind(adapter);
    const expected = snapshot(adapter);
    const clone = composer.cloneNode(true);
    form.append(clone);
    await Promise.resolve();

    expect(adapter.isReady()).toBe(false);
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    button.click();
    expect(onAttempt).not.toHaveBeenCalled();
    expect(received).not.toHaveBeenCalled();
    composer.remove();
    expect(adapter.isReady()).toBe(true);
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(onInvalidate).toHaveBeenCalledTimes(2);

    const secondButton = button.cloneNode(true);
    form.append(secondButton);
    expect(adapter.isReady()).toBe(false);
    expect(adapter.read()).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
  });

  it('reports an uncancelable known attempt as degraded until rebind', () => {
    const { composer, received } = fixture();
    const adapter = createFixtureAdapter(document);
    const { onAttempt, onInvalidate } = bind(adapter);
    const expected = snapshot(adapter);
    composer.dispatchEvent(enter({ cancelable: false }));

    expect(adapter.isReady()).toBe(false);
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    expect(onInvalidate).toHaveBeenCalledOnce();
    expect(onAttempt).not.toHaveBeenCalled();
    expect(received).not.toHaveBeenCalled();
  });

  it('reads line breaks, replaces as plain text, and does not submit', () => {
    const { composer, received } = fixture();
    const adapter = createFixtureAdapter(document);
    const { onAttempt, onInvalidate } = bind(adapter);
    composer.innerHTML = 'first<br>second<div><br></div><div>last <span>line</span></div>';
    const expected = snapshot(adapter);
    expect(expected.text).toBe('first\nsecond\n\nlast line');
    const input = vi.fn();
    composer.addEventListener('input', input);
    onInvalidate.mockClear();

    const replacement = '<span>plain</span>\n\n[TOKEN_1]';
    const result = adapter.replace(expected, replacement);
    expect(result).toEqual({ ok: true, value: snapshot(adapter) });
    expect(snapshot(adapter).text).toBe(replacement);
    expect(composer.querySelector('span')).toBeNull();
    expect(input).toHaveBeenCalledOnce();
    expect(onInvalidate).toHaveBeenCalledOnce();
    expect(onAttempt).not.toHaveBeenCalled();
    expect(received).not.toHaveBeenCalled();
  });

  it('reports replacement readback mismatch and leaves the original snapshot stale', () => {
    const { composer, received } = fixture();
    const adapter = createFixtureAdapter(document);
    bind(adapter);
    const expected = snapshot(adapter);
    composer.addEventListener('input', () => { composer.textContent = 'provider rewrite'; });

    expect(adapter.replace(expected, 'preview')).toEqual({ ok: false, code: 'MASK_ERROR' });
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    expect(received).not.toHaveBeenCalled();
  });

  it('invalidates route changes and removes all handlers when unbound twice', async () => {
    const { composer, button, received } = fixture();
    const adapter = createFixtureAdapter(document);
    const { onAttempt, onInvalidate, unbind } = bind(adapter);
    const expected = snapshot(adapter);
    window.history.pushState(null, '', '/mock-route');
    expect(adapter.commit(expected)).toEqual({ ok: false, code: 'STALE' });
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onInvalidate).toHaveBeenCalledTimes(2);

    const latest = snapshot(adapter);
    unbind();
    unbind();
    composer.textContent = 'new draft';
    composer.dispatchEvent(new InputEvent('input', { bubbles: true }));
    window.dispatchEvent(new PopStateEvent('popstate'));
    await Promise.resolve();
    expect(adapter.commit(latest)).toEqual({ ok: false, code: 'ADAPTER_UNAVAILABLE' });
    expect(onInvalidate).toHaveBeenCalledTimes(2);
    button.click();
    expect(onAttempt).not.toHaveBeenCalled();
    expect(received).toHaveBeenCalledOnce();
  });
});
