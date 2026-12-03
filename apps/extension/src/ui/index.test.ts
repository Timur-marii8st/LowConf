// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DialogModel, GateUI } from '../ports';
import { createUI } from './index';

function shadow(): ShadowRoot {
  const root = document.querySelector('lovconf-gate')?.shadowRoot;
  if (!root) throw new Error('Expected the LovConf shadow root');
  return root;
}

function dialog(): HTMLDialogElement {
  const element = shadow().querySelector('dialog');
  if (!element) throw new Error('Expected a LovConf dialog');
  return element;
}

function button(label: string): HTMLButtonElement {
  const element = Array.from(dialog().querySelectorAll('button'))
    .find((candidate) => candidate.textContent?.trim() === label);
  if (!element) throw new Error(`Expected button ${label}`);
  return element;
}

function key(el: HTMLElement, value: string, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: value, shiftKey, bubbles: true, cancelable: true, composed: true,
  });
  el.dispatchEvent(event);
  return event;
}

describe('createUI', () => {
  let ui: GateUI;
  let editor: HTMLTextAreaElement;

  beforeEach(() => {
    // jsdom provides the element but lacks the native dialog methods.
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: {
        configurable: true,
        value(this: HTMLDialogElement) { this.open = true; },
      },
      close: {
        configurable: true,
        value(this: HTMLDialogElement) { this.open = false; },
      },
    });

    editor = document.createElement('textarea');
    document.body.append(editor);
    editor.focus();
    ui = createUI();
  });

  afterEach(() => {
    ui.close();
    document.querySelector('lovconf-gate')?.remove();
    editor.remove();
  });

  it.each([
    ['WARN', 'Предупреждение ЛовКонф', 'Подтвердить отправку'],
    ['MASK', 'ЛовКонф предлагает замену', 'Применить замену'],
  ] as const)('shows the permitted %s action and ignores synthetic confirmation', (action, title, label) => {
    const onChoice = vi.fn();
    const category = { kind: 'EMAIL', count: 2, raw: '<img src="lovconf-fixture">' } as const;
    ui.show({ action, categories: [category] }, onChoice);

    const element = dialog();
    expect(element.open).toBe(true);
    expect(element.querySelector('h2')?.textContent).toBe(title);
    expect(element.getAttribute('aria-labelledby')).toBe(element.querySelector('h2')?.id);
    expect(element.textContent).toContain('Адреса электронной почты 2');
    expect(element.textContent).not.toContain(category.raw);
    expect(element.querySelector('img')).toBeNull();
    expect(Array.from(element.querySelectorAll('button'), (item) => item.textContent?.trim()))
      .toEqual(['Отмена', label]);
    if (action === 'MASK') expect(element.textContent).toContain('в исходном поле чата');

    const proceed = button(label);
    proceed.click();
    proceed.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
    expect(onChoice).not.toHaveBeenCalled();
    expect(dialog()).toBe(element);
    expect(element.open).toBe(true);

    const cancel = button('Отмена');
    cancel.click();
    cancel.click();
    expect(onChoice.mock.calls).toEqual([['CANCEL']]);
    expect(shadow().querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(editor);
  });

  it('shows a failure reason in BLOCK with only a dismiss action', () => {
    const onChoice = vi.fn();
    ui.show({ action: 'BLOCK', categories: [], failureCode: 'INVALID_POLICY' }, onChoice);

    expect(dialog().textContent).toContain('Отправка заблокирована');
    expect(dialog().textContent).toContain('Правила проверки недоступны');
    expect(dialog().querySelectorAll('button')).toHaveLength(1);
    expect(shadow().activeElement).toBe(button('Закрыть'));
    button('Закрыть').click();
    expect(onChoice.mock.calls).toEqual([['CANCEL']]);
  });

  it('focuses cancel, keeps Tab in the dialog and restores composer focus on Escape', () => {
    const onChoice = vi.fn();
    ui.show({ action: 'WARN', categories: [] }, onChoice);
    const cancel = button('Отмена');
    const proceed = button('Подтвердить отправку');

    expect(shadow().activeElement).toBe(cancel);
    expect(key(cancel, 'Tab', true).defaultPrevented).toBe(true);
    expect(shadow().activeElement).toBe(proceed);
    expect(key(proceed, 'Tab').defaultPrevented).toBe(true);
    expect(shadow().activeElement).toBe(cancel);
    expect(key(cancel, 'Escape').defaultPrevented).toBe(true);
    expect(onChoice.mock.calls).toEqual([['CANCEL']]);
    expect(document.activeElement).toBe(editor);
  });

  it('consumes native cancel and ignores further events from that dialog', () => {
    const onChoice = vi.fn();
    ui.show({ action: 'MASK', categories: [] }, onChoice);
    const element = dialog();
    const event = new Event('cancel', { cancelable: true });
    element.dispatchEvent(event);
    element.dispatchEvent(new Event('cancel', { cancelable: true }));

    expect(event.defaultPrevented).toBe(true);
    expect(onChoice.mock.calls).toEqual([['CANCEL']]);
    expect(document.activeElement).toBe(editor);
  });

  it('invalidates replaced callbacks and closes programmatically without choosing', () => {
    const stale = vi.fn();
    const current = vi.fn();
    const model: DialogModel = { action: 'WARN', categories: [] };
    ui.show(model, stale);
    const previous = button('Подтвердить отправку');
    ui.show(model, current);
    previous.click();
    expect(dialog().open).toBe(true);
    expect(stale).not.toHaveBeenCalled();

    ui.close();
    ui.close();
    expect(current).not.toHaveBeenCalled();
    expect(shadow().querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(editor);
  });

  it('exposes all status changes and keeps degraded visible in the open dialog', () => {
    ui.setStatus('READY');
    const status = shadow().querySelector('[role="status"]');
    expect(status?.textContent).toBe('ЛовКонф готов к проверке');
    ui.setStatus('CHECKING');
    expect(status?.textContent).toBe('ЛовКонф проверяет запрос');
    ui.show({ action: 'BLOCK', categories: [] }, vi.fn());
    const element = dialog();

    ui.setStatus('DEGRADED');
    expect(status?.textContent).toBe('ЛовКонф: проверка отправки недоступна');
    expect(dialog()).toBe(element);
    expect(element.textContent).toContain('проверка отправки недоступна');
    expect(shadow().activeElement).toBe(button('Закрыть'));
    ui.close();
    expect(status?.isConnected).toBe(true);
  });
});
