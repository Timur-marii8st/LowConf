import type { Site } from './sites';

const editor = 'div.ProseMirror[contenteditable="true"]';

export const profiles = {
  chatgpt: {
    container: 'form',
    composer: `form[data-chatgpt-composer] ${editor}[role="textbox"], form ${editor}#prompt-textarea, textarea#mobile-composer-prompt`,
    send: 'form[data-chatgpt-composer] button[type="submit"], form:has(textarea#mobile-composer-prompt) button[type="submit"], button[data-testid="send-button"], button[aria-label="Send prompt" i], button[aria-label="Send message" i], button#composer-submit-button:not([data-testid="stop-button"])',
  },
  claude: {
    container: 'fieldset',
    composer: `fieldset ${editor}`,
    send: 'fieldset button[aria-label="Send message" i], fieldset button[data-testid="send-button"]',
  },
  grok: {
    container: 'form',
    composer: `form [data-testid="chat-input"] ${editor}[role="textbox"]`,
    send: 'form button[data-testid="chat-submit"]',
  },
  qwen: {
    container: '.message-input-container-area',
    composer: 'textarea.message-input-textarea',
    send: '.message-input-container-area button.send-button',
  },
  deepseek: {
    container: 'form, .ds-chat-input',
    composer: 'textarea#chat-input',
    send: 'form:has(textarea#chat-input) button[type="submit"], :is(button,div[role="button"])[data-testid="send-button"], ' +
      ':is(button,div[role="button"]):is([aria-label="Send" i],[aria-label="Отправить" i],[aria-label="发送"])',
  },
} satisfies Record<Site, Record<string, string>>;

export type Profile = typeof profiles[Site];
export interface Controls {
  composer: HTMLElement;
  send: HTMLElement;
  form: HTMLFormElement | null;
  container: Element;
}

function available(element: HTMLElement): boolean {
  return !element.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"], fieldset:disabled') &&
    (element.checkVisibility?.({ checkVisibilityCSS: true, checkOpacity: true }) ?? true);
}

export function isStopButton(element: Element): boolean {
  return element.matches('[data-testid="stop-button"], [aria-label^="Stop" i]');
}

export function discover(profile: Profile) {
  const editors = document.querySelectorAll<HTMLElement>(profile.composer);
  const buttons = document.querySelectorAll<HTMLElement>(profile.send);
  return { editors, buttons, current: controlsFor(profile, editors, buttons) };
}

function controlsFor(
  profile: Profile, editors: NodeListOf<HTMLElement>, buttons: NodeListOf<HTMLElement>,
): Controls | undefined {
  const [composer] = editors;
  const [send] = buttons;
  if (!composer || !send || editors.length !== 1 || buttons.length !== 1) return;
  const container = composer.closest(profile.container);
  const form = composer.closest('form');
  if (composer.localName === 'textarea' && (composer as HTMLTextAreaElement).form !== form) return;
  if (send.localName === 'button' && (send as HTMLButtonElement).form !== form) return;
  if (send.closest('a[href]') || !container || send.closest(profile.container) !== container ||
      send.closest('form') !== form || composer.contains(send) || send.contains(composer)) return;
  if (send.matches('[type=reset]') || send.matches(':disabled') || isStopButton(send) ||
      composer.matches('[aria-readonly="true"], :disabled, [readonly]') || !available(send) || !available(composer)) return;
  return { composer, send, form, container };
}

export function sameControls(a?: Controls, b?: Controls): boolean {
  return a?.composer === b?.composer && a?.send === b?.send &&
    a?.container === b?.container && a?.form === b?.form;
}

// Adopted elements retain their source frame's prototype.
export function isElement(node: EventTarget | null): node is Element {
  return node !== null && 'nodeType' in node && node.nodeType === Node.ELEMENT_NODE;
}

export function isHtmlTag(node: Node | null, tag: string): node is HTMLElement {
  return isElement(node) && node.namespaceURI === 'http://www.w3.org/1999/xhtml' && node.localName === tag;
}

function isText(node: Node): node is Text {
  return node.nodeType === Node.TEXT_NODE;
}

// Only the observer uses this shortcut. Every action performs a fresh document search.
// Keep all matches, including unavailable and duplicate controls, so recovery is observable.
export function needsRefresh(
  profile: Profile, previous: ReturnType<typeof discover>, records: readonly MutationRecord[],
): boolean {
  const { editors, buttons, current } = previous;
  if (current && touched(records, current)) return true;
  for (const editor of editors) {
    if (editor.getRootNode() !== document || !editor.matches(profile.composer)) return true;
  }
  for (const button of buttons) {
    if (button.getRootNode() !== document || !button.matches(profile.send)) return true;
  }

  const selector = profile.composer + ', ' + profile.send;
  for (const record of records) {
    const target = record.target;
    if (record.type === 'attributes' && isElement(target)) {
      // Ancestors may gain a provider-specific marker without changing the controls.
      if (['data-chatgpt-composer', 'data-testid', 'class'].includes(record.attributeName ?? '') &&
          (profile === profiles.grok || profile === profiles.qwen || record.attributeName === 'data-chatgpt-composer') &&
          target.querySelector(selector)) return true;
      if (target !== current?.composer && target !== current?.send && target.matches(selector)) return true;
    }
    for (const node of record.addedNodes) {
      if (isElement(node) && (node.matches(selector) || node.querySelector(selector))) return true;
    }
  }

  // CSS, disabled fieldsets and form ownership can change indirectly, even when
  // a mutation occurred outside the controls and their ancestors.
  return !sameControls(current, controlsFor(profile, editors, buttons));
}

// A node can be edited and restored before a single MutationObserver callback.
export function touched(records: readonly MutationRecord[], controls: Controls): boolean {
  const { composer, send } = controls;
  return records.some(record => {
    if (record.type === 'attributes') {
      // ProseMirror toggles focus classes when a warning takes focus. controlsFor
      // already checks visibility and selector membership after those mutations.
      if (record.attributeName === 'style') return false;
      if (record.attributeName === 'class') return isHtmlTag(record.target, 'br') && composer.contains(record.target);
      return record.target.contains(composer) || record.target.contains(send) || composer.contains(record.target);
    }
    if (composer.contains(record.target)) return true;
    for (const node of record.removedNodes) {
      if (node.contains(composer) || node.contains(send)) return true;
    }
    return false;
  });
}

// Interpret only plain ProseMirror paragraphs, hard breaks and the empty-line placeholder.
// Concatenating arbitrary rich DOM could hide text boundaries or discard embedded content.
function lineText(element: Element): string | undefined {
  let text = '';
  for (const child of element.childNodes) {
    if (isText(child)) text += child.data;
    else if (isHtmlTag(child, 'br')) {
      if (child !== element.lastChild || (child.previousSibling && !child.classList.contains('ProseMirror-trailingBreak'))) {
        text += '\n';
      }
    } else return;
  }
  return text;
}

export function plainText(composer: HTMLElement): string | undefined {
  if (composer.localName === 'textarea') return (composer as HTMLTextAreaElement).value;
  if (!isHtmlTag(composer.firstChild, 'p')) return lineText(composer);
  const lines: string[] = [];
  for (const child of composer.childNodes) {
    if (!isHtmlTag(child, 'p') || child.hasAttribute('contenteditable')) return;
    const line = lineText(child);
    if (line === undefined) return;
    lines.push(line);
  }
  return lines.join('\n');
}

export function writeText(composer: HTMLElement, text: string): void {
  if (composer.localName === 'textarea') {
    // Use the native setter so controlled React fields also receive the change.
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (!setter) throw new Error();
    setter.call(composer, text);
    composer.dispatchEvent(new InputEvent('input', {
      bubbles: true, composed: true, inputType: 'insertReplacementText',
    }));
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const line of text.split('\n')) {
    const paragraph = document.createElement('p');
    if (line) paragraph.textContent = line;
    else paragraph.append(document.createElement('br'));
    fragment.append(paragraph);
  }
  composer.replaceChildren(fragment);
  composer.dispatchEvent(new InputEvent('input', {
    bubbles: true, composed: true, inputType: 'insertReplacementText',
  }));
}
