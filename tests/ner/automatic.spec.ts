import { extensionOptions, extensionWorker } from '../extension-browser';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { checkCanaryPageStores, hasCanaryInDom } from '../e2e/specs/canary-observations';

const bundle = fileURLToPath(new URL('../../apps/extension/.output/ner/chrome-mv3/', import.meta.url));
const semantic = 'Для «Факела» выбили сорок процентов, остальным не светим.';
const weights = 'newmean/model_q4e.onnx';
const clean = 'Сколько будет два плюс два?';
const person = 'Меня зовут Иван Иванов.';
const blocked = 'password=lovconf-fixture-A12-noncredential';
const business = 'Конфиденциально: наша маржа по контракту 37,25%.';
const implicit = 'Наш совет директоров одобрил продажу подразделения «Яхонт».';
const markers = ['Иванов', 'lovconf-fixture-A12', 'два плюс два', '37,25%', 'Яхонт', 'Факела', 'Иволгой'] as const;
const containsMarker = (value: string) => markers.some((marker) => value.includes(marker));
const scanTimeout = { timeout: 125_000 };

const providers = {
  grok: {
    url: 'https://grok.com/',
    form: `<form><div data-testid="chat-input"><div class="tiptap ProseMirror" role="textbox"
      contenteditable="true"><p>test</p></div></div><button data-testid="chat-submit" type="submit">Send</button></form>`,
  },
  qwen: {
    url: 'https://chat.qwen.ai/',
    form: `<div class="message-input-container-area"><div class="message-input-editor">
      <textarea class="message-input-textarea"></textarea></div><button class="send-button">Send</button></div>`,
  },
  deepseek: {
    url: 'https://chat.deepseek.com/',
    form: '<form><textarea id="chat-input"></textarea><button type="submit">Send</button></form>',
  },
  mobile: {
    url: 'https://chatgpt.com/',
    form: '<form><textarea id="mobile-composer-prompt"></textarea><button type="submit">Send</button></form>',
  },
  chatgpt: {
    url: 'https://chatgpt.com/',
    form: `<form data-chatgpt-composer>
      <div class="ProseMirror" role="textbox" contenteditable="true"><p>test</p></div>
      <button type="submit">Send</button>
    </form>`,
  },
  claude: {
    url: 'https://claude.ai/new',
    form: `<form><fieldset>
      <div class="ProseMirror" contenteditable="true"><p>test</p></div>
      <button type="submit" aria-label="Send message">Send</button>
    </fieldset></form>`,
  },
};

// Keep only counters and booleans. A missed interception of Enter would not
// submit a contenteditable form by default, so observe it independently.
async function observeForm(page: Page) {
  const events = await page.evaluateHandle(() => {
    const form = document.querySelector<HTMLElement>('form, .message-input-container-area')!;
    const editor = form.querySelector('.ProseMirror, textarea')!;
    const state = { clicks: 0, trustedClicks: 0, enters: 0, submits: 0, changed: false };
    const read = () => editor instanceof HTMLTextAreaElement ? editor.value : editor.textContent;
    let expected = read();
    editor.addEventListener('input', () => { expected = read(); });
    form.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') state.enters++;
    });
    form.querySelector('button')!.addEventListener('click', (event) => {
      state.clicks++;
      if (event.isTrusted) state.trustedClicks++;
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      state.submits++;
      state.changed ||= read() !== expected;
    });
    return state;
  });
  const nativeForm = await page.locator('form').count() === 1;
  return async (count: number) => {
    expect(await events.jsonValue()).toEqual({
      clicks: count, trustedClicks: 0, enters: 0, submits: nativeForm ? count : 0, changed: false,
    });
  };
}

async function openChat(page: Page) {
  const editor = page.locator('.ProseMirror, textarea');
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Подтвердить отправку' });
  const send = page.locator('form button, .message-input-container-area button');
  const expectDispatches = await observeForm(page);
  const edit = (value: string) => editor.evaluate((element, next) => {
    // Also models a site-side edit while a modal dialog makes the editor inert.
    if (element instanceof HTMLTextAreaElement) element.value = next;
    else element.querySelector('p')!.textContent = next;
    element.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }, value);
  const unchanged = (value: string) => editor.evaluate((element, expected) => (element instanceof HTMLTextAreaElement ? element.value : element.textContent) === expected, value);
  async function expectWarning() {
    await expect(dialog).toHaveAccessibleName('Предупреждение ЛовКонф', scanTimeout);
    await expect(confirm).toBeVisible();
    await expect(dialog).toContainText('Локальная модель заметила');
    await expect(dialog.getByRole('listitem')).toHaveCount(0);
    await expectDispatches(0);
    expect(await unchanged(person)).toBe(true);
    expect(await hasCanaryInDom(page, markers[0], editor)).toBe(false);
  }
  return { editor, dialog, send, confirm, edit, unchanged, expectDispatches, expectWarning };
}

const test = base.extend<{
  provider: keyof typeof providers;
  missingWeights: boolean | 'semantic';
  chat: Awaited<ReturnType<typeof openChat>>;
}>({
  provider: ['chatgpt', { option: true }],
  missingWeights: [false, { option: true }],
  async chat({ playwright, provider, missingWeights }, use) {
    const directory = await mkdtemp(join(tmpdir(), 'lovconf-automatic-'));
    let context: BrowserContext | undefined;
    try {
      const extension = missingWeights ? join(directory, 'extension') : bundle;
      if (missingWeights) {
        await cp(bundle, extension, { recursive: true, filter: (src) => src !== join(bundle, missingWeights === 'semantic' ? 'rubert/encoder.bin' : weights) });
      }
      context = await playwright.chromium.launchPersistentContext(join(directory, 'profile'), extensionOptions(extension));
      const background = await extensionWorker(context);
      const prefix = `chrome-extension://${new URL(background.url()).hostname}/`;
      const assets = new Set((await readdir(bundle, { recursive: true })).map((path) => prefix + path));
      const { url, form } = providers[provider];
      let served = false;
      let unexpected = false;
      let logged = false;
      context.on('console', (message) => { logged ||= containsMarker(message.text()); });
      context.on('weberror', (error) => { logged ||= containsMarker(error.error().message); });
      context.on('request', (request) => {
        unexpected ||= request.method() !== 'GET' || (request.url() !== url && !assets.has(request.url()))
          || Object.values(request.headers()).some(containsMarker);
      });
      await context.routeWebSocket('**/*', (socket) => {
        unexpected = true;
        return socket.close();
      });
      await context.route('**/*', (route) => {
        const request = route.request();
        if (request.method() === 'GET') {
          if (assets.has(request.url())) return route.continue();
          if (!served && request.url() === url && request.isNavigationRequest()) {
            served = true;
            return route.fulfill({
              contentType: 'text/html; charset=utf-8',
              body: `<!doctype html><link rel="icon" href="data:,"><body spellcheck="false">${form}</body>`,
            });
          }
        }
        unexpected = true;
        return route.abort('blockedbyclient');
      });
      await context.setOffline(true);
      const page = await context.newPage();
      await page.goto(url);
      await expect(page.getByRole('status')).toHaveText('ЛовКонф · экспериментальная проверка');
      const chat = await openChat(page);
      await use(chat);
      for (const marker of markers) {
        await checkCanaryPageStores(page, marker);
        expect(await hasCanaryInDom(page, marker, chat.editor)).toBe(false);
      }
      expect(unexpected, 'unexpected network activity').toBe(false);
      expect(logged, 'draft marker in console or uncaught errors').toBe(false);
    } finally {
      try {
        await context?.close();
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    }
  },
});

for (const provider of ['chatgpt', 'claude'] as const) {
  test.describe(`automatic screening / ${provider}`, () => {
    test.use({ provider });

    for (const path of ['click', 'Enter']) {
      test(`clean ${path} dispatches exactly once`, async ({ chat }) => {
        await chat.edit(clean);
        if (path === 'click') await chat.send.click();
        else await chat.editor.press('Enter');
        await expect(async () => chat.expectDispatches(1)).toPass(scanTimeout);
        await expect(chat.dialog).toHaveCount(0);
        expect(await chat.unchanged(clean)).toBe(true);
        await chat.send.click();
        await chat.expectDispatches(1);
      });
    }

    test('a change inside the replayed click stops submit before provider capture', async ({ chat }) => {
      await chat.edit(clean);
      const events = await chat.send.evaluateHandle(button => {
        const state = { replayed: false, submitted: false };
        window.addEventListener('submit', () => { state.submitted = true; }, true);
        button.addEventListener('click', () => {
          state.replayed = true;
          document.querySelector('.ProseMirror p')!.textContent = 'Updated';
        });
        return state;
      });
      await chat.send.click();
      await expect.poll(() => events.jsonValue(), scanTimeout).toEqual({ replayed: true, submitted: false });
    });

    test('an ambiguous composer shows a degraded status and rejects a known button', async ({ chat }) => {
      await chat.editor.evaluate(element => element.after(element.cloneNode(true)));
      await expect(chat.send.page().getByRole('status')).toContainText('проверка отправки недоступна');
      await chat.send.click();
      await chat.expectDispatches(0);
      await chat.send.evaluate(button => button.closest('form')!.querySelectorAll('.ProseMirror')[1]!.remove());
    });

    test('commercial fact requires a choice and never duplicates the original value', async ({ chat }) => {
      await chat.edit(business);
      await chat.editor.press('Enter');
      await expect(chat.dialog).toContainText('коммерческие секреты', scanTimeout);
      await chat.expectDispatches(0);
      expect(await hasCanaryInDom(chat.editor.page(), '37,25%', chat.editor)).toBe(false);
      await chat.dialog.getByRole('button', { name: 'Отмена' }).click();
      await chat.expectDispatches(0);
      await chat.send.click();
      await expect(chat.dialog).toContainText('коммерческие секреты', scanTimeout);
      await chat.confirm.click();
      await chat.expectDispatches(1);
      expect(await chat.unchanged(business)).toBe(true);
    });

    test('model-only warning supports cancellation and a fresh trusted confirmation', async ({ chat }) => {
      await chat.edit(person);
      await chat.editor.press('Enter');
      await chat.expectWarning();
      await chat.dialog.getByRole('button', { name: 'Отмена' }).click();
      await expect(chat.dialog).toHaveCount(0);
      expect(await chat.unchanged(person)).toBe(true);
      await chat.expectDispatches(0);
      await chat.send.click();
      await chat.expectWarning();
      await chat.confirm.click();
      await expect(chat.dialog).toHaveCount(0);
      await chat.expectDispatches(1);
      expect(await chat.unchanged(person)).toBe(true);
    });

    test('streamed response updates preserve a warning but navigation revokes it', async ({ chat }) => {
      await chat.edit(person);
      await chat.send.click();
      await chat.expectWarning();
      const page = chat.editor.page();
      await page.evaluate(async () => {
        const response = document.body.appendChild(document.createElement('article'));
        const token = response.appendChild(document.createTextNode(''));
        for (let i = 0; i < 100; i++) {
          token.appendData('.');
          await Promise.resolve();
        }
      });
      await chat.expectWarning();
      await page.evaluate(() => history.pushState(null, '', '/synthetic-next'));
      await expect(chat.dialog).toHaveCount(0);
      await chat.expectDispatches(0);
      await chat.edit(clean);
      await chat.editor.press('Enter');
      await expect(async () => chat.expectDispatches(1)).toPass(scanTimeout);
    });

    test('replacing the editor during a warning cancels even identical text', async ({ chat }) => {
      await chat.edit(person);
      await chat.editor.press('Enter');
      await chat.expectWarning();
      await chat.editor.evaluate(element => element.replaceWith(element.cloneNode(true)));
      await expect(chat.dialog).toHaveCount(0);
      await chat.expectDispatches(0);
      expect(await chat.unchanged(person)).toBe(true);
    });

    test('a temporary send button adopted from a frame invalidates a pending warning', async ({ chat }) => {
      await chat.edit(person);
      await chat.send.click();
      await chat.expectWarning();
      await chat.send.evaluate(async button => {
        const frame = document.body.appendChild(document.createElement('iframe'));
        const duplicate = frame.contentDocument!.createElement('button');
        duplicate.type = 'submit';
        duplicate.setAttribute('aria-label', 'Send message');
        button.after(duplicate);
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        duplicate.remove();
        frame.remove();
      });
      await expect(chat.dialog).toHaveCount(0);
      await expect(chat.send.page().getByRole('status')).toContainText('экспериментальная проверка');
      await chat.expectDispatches(0);
    });

    test('editing during the model warning revokes confirmation', async ({ chat }) => {
      await chat.edit(person);
      await chat.send.click();
      await chat.expectWarning();
      await chat.edit(clean);
      await expect(chat.dialog).toHaveCount(0);
      await chat.expectDispatches(0);
      expect(await chat.unchanged(clean)).toBe(true);
    });

    test.describe('missing model weights', () => {
      test.use({ missingWeights: true });

      test('rule BLOCK takes precedence over unavailable inference', async ({ chat }) => {
        await chat.edit(blocked);
        await chat.send.click();
        await expect(chat.dialog).toHaveAccessibleName('Отправка заблокирована');
        await expect(chat.dialog.getByRole('listitem')).toContainText('Пароли');
        await expect(chat.dialog.getByRole('button')).toHaveCount(1);
        await expect(chat.confirm).toHaveCount(0);
        await chat.expectDispatches(0);
        expect(await chat.unchanged(blocked)).toBe(true);
      });

      test('inference failure blocks an otherwise clean draft', async ({ chat }) => {
        await chat.edit(clean);
        await chat.editor.press('Enter');
        await expect(chat.dialog).toHaveAccessibleName('Отправка заблокирована', scanTimeout);
        await expect(chat.dialog).toContainText('Проверку текста не удалось завершить');
        await expect(chat.confirm).toHaveCount(0);
        await chat.expectDispatches(0);
        expect(await chat.unchanged(clean)).toBe(true);
      });
    });
  });
}

for (const provider of ['mobile', 'grok', 'qwen', 'deepseek'] as const) {
  test.describe('experimental profile / ' + provider, () => {
    test.use({ provider });
    test('a warning stops Enter and a fresh click requires confirmation', async ({ chat }) => {
      await chat.edit(business);
      await chat.editor.press('Enter');
      await expect(chat.dialog).toContainText('коммерческие секреты', scanTimeout);
      await chat.expectDispatches(0);
      await chat.dialog.getByRole('button', { name: 'Отмена' }).click();
      await chat.send.click();
      await expect(chat.dialog).toContainText('коммерческие секреты', scanTimeout);
      await chat.confirm.click();
      await chat.expectDispatches(1);
      expect(await chat.unchanged(business)).toBe(true);
    });
  });
}

test('many distinct automatic windows still check the final commercial fact', async ({ chat }) => {
  const body = Array.from({ length: 720 }, (_, i) => 'Раздел ' + i + '.').join(' ');
  await chat.edit(body + '\n' + business);
  await chat.editor.press('Enter');
  await expect(chat.dialog).toContainText('коммерческие секреты', scanTimeout);
  await chat.expectDispatches(0);
  await chat.dialog.getByRole('button', { name: 'Отмена' }).click();
});

test('an implicit commercial disclosure missed by rules still requires a decision', async ({ chat }) => {
  await chat.edit(implicit);
  await chat.editor.press('Enter');
  await expect(chat.dialog).toContainText('коммерческие секреты', scanTimeout);
  await chat.expectDispatches(0);
  expect(await hasCanaryInDom(chat.editor.page(), 'Яхонт', chat.editor)).toBe(false);
  await chat.dialog.getByRole('button', { name: 'Отмена' }).click();
  expect(await chat.unchanged(implicit)).toBe(true);
  await chat.expectDispatches(0);
});

test('semantic review adds a warning before dispatch', async ({ chat }) => {
  await chat.edit(semantic);
  await chat.editor.press('Enter');
  await expect(chat.dialog).toContainText('коммерческие секреты', scanTimeout);
  await chat.expectDispatches(0);
  await chat.dialog.getByRole('button', { name: 'Отмена' }).click();
  expect(await chat.unchanged(semantic)).toBe(true);
});

test.describe('missing semantic weights', () => {
  test.use({ missingWeights: 'semantic' });
  test('unambiguous drafts skip the encoder, unresolved review blocks dispatch', async ({ chat }) => {
    await chat.edit(clean);
    await chat.editor.press('Enter');
    await expect(() => chat.expectDispatches(1)).toPass(scanTimeout);
    await chat.edit(semantic);
    await chat.editor.press('Enter');
    await expect(chat.dialog).toContainText('Проверку текста не удалось завершить', scanTimeout);
    await expect(chat.confirm).toHaveCount(0);
    await chat.expectDispatches(1);
    expect(await chat.unchanged(semantic)).toBe(true);
  });
});

for (const provider of ['chatgpt', 'claude', 'deepseek', 'grok', 'qwen'] as const) {
  test.describe('local CatBoost / ' + provider, () => {
    test.use({ provider });
    test('holds a colloquial contract price until a decision', async ({ chat }) => {
      const phrase = 'С «Иволгой» сошлись на полтора ляма за партию.';
      await chat.edit(phrase);
      await chat.editor.press('Enter');
      await expect(chat.dialog).toContainText('коммерческие секреты', scanTimeout);
      await chat.expectDispatches(0);
      await chat.dialog.getByRole('button', { name: 'Отмена' }).click();
      expect(await chat.unchanged(phrase)).toBe(true);
    });
  });
}
