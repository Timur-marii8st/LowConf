import type { ProviderId } from '@lovconf/contracts';

const editor = 'div.ProseMirror[contenteditable="true"]';

export const profiles = {
  chatgpt: {
    container: 'form',
    composer: `form[data-chatgpt-composer] ${editor}[role="textbox"], form ${editor}#prompt-textarea`,
    send: 'form[data-chatgpt-composer] button[type="submit"], form button[data-testid="send-button"], form button[aria-label="Send prompt" i]',
  },
  claude: {
    container: 'fieldset',
    composer: `fieldset ${editor}`,
    send: 'fieldset button[aria-label="Send message" i], fieldset button[data-testid="send-button"]',
  },
} satisfies Record<ProviderId, Record<string, string>>;

export type Profile = typeof profiles[ProviderId];
export interface Controls {
  composer: HTMLElement;
  send: HTMLButtonElement;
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

export function controlsFor(profile: Profile): Controls | undefined {
  const editors = document.querySelectorAll<HTMLElement>(profile.composer);
  const buttons = document.querySelectorAll<HTMLButtonElement>(profile.send);
  const [composer] = editors;
  const [send] = buttons;
  if (!composer || !send || editors.length !== 1 || buttons.length !== 1) return;
  const container = composer.closest(profile.container);
  const form = composer.closest('form');
  if (!container || send.closest(profile.container) !== container || send.form !== form ||
      send.closest('form') !== form || composer.contains(send) || send.contains(composer)) return;
  if (send.type === 'reset' || send.matches(':disabled') || isStopButton(send) ||
      composer.matches('[aria-readonly="true"]') || !available(send) || !available(composer)) return;
  return { composer, send, form, container };
}

export function sameControls(a?: Controls, b?: Controls): boolean {
  return a?.composer === b?.composer && a?.send === b?.send &&
    a?.container === b?.container && a?.form === b?.form;
}

// A node can be edited and restored before a single MutationObserver callback.
export function touched(records: readonly MutationRecord[], controls: Controls): boolean {
  const { composer, send } = controls;
  return records.some(record => {
    if (record.type === 'attributes') {
      // ProseMirror toggles focus classes when a warning takes focus. controlsFor
      // already checks visibility and selector membership after those mutations.
      if (record.attributeName === 'style') return false;
      if (record.attributeName === 'class') return record.target instanceof HTMLBRElement && composer.contains(record.target);
      return record.target.contains(composer) || record.target.contains(send) || composer.contains(record.target);
    }
    if (composer.contains(record.target)) return true;
    return [...record.removedNodes].some(node => node.contains(composer) || node.contains(send));
  });
}

// Interpret only plain ProseMirror paragraphs, hard breaks and the empty-line placeholder.
// Concatenating arbitrary rich DOM could hide text boundaries or discard embedded content.
function lineText(element: Element): string | undefined {
  let text = '';
  for (const child of element.childNodes) {
    if (child instanceof Text) text += child.data;
    else if (child instanceof HTMLBRElement) {
      if (child !== element.lastChild || (child.previousSibling && !child.classList.contains('ProseMirror-trailingBreak'))) {
        text += '\n';
      }
    } else return;
  }
  return text;
}

export function plainText(composer: HTMLElement): string | undefined {
  if (!(composer.firstChild instanceof HTMLParagraphElement)) return lineText(composer);
  const lines: string[] = [];
  for (const child of composer.childNodes) {
    if (!(child instanceof HTMLParagraphElement) || child.hasAttribute('contenteditable')) return;
    const line = lineText(child);
    if (line === undefined) return;
    lines.push(line);
  }
  return lines.join('\n');
}

export function writeText(composer: HTMLElement, text: string): void {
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
