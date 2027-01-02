import { extensionOptions, extensionWorker } from '../extension-browser';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { checkCanaryPageStores, hasCanaryInDom } from '../e2e/specs/canary-observations';

const bundle = fileURLToPath(new URL('../../apps/extension/.output/ner/chrome-mv3/', import.meta.url));
const semantic = 'Для «Факела» выбили сорок процентов, остальным не светим.';
const weights = 'newmean/model_q4e.onnx';
const draft = '😀 Меня зовут Иван Иванов, почта alice@example.com.';
const markers = ['Иванов', 'alice@example.com', '37,25%', 'Яхонт', 'Факела', 'Иволгой'];
const containsMarker = (value: string) => markers.some((marker) => value.includes(marker));

async function restrictNetwork(page: Page, prefix: string, holdWorker: boolean) {
  const context = page.context();
  // Allow the same exact local GETs even in the copy missing its ONNX file.
  const allowed = new Set((await readdir(bundle, { recursive: true })).map((path) => prefix + path));
  let unexpected = false;
  let logged = false;
  context.on('console', (message) => { logged ||= containsMarker(message.text()); });
  context.on('weberror', (error) => { logged ||= containsMarker(error.error().message); });
  context.on('request', (request) => {
    unexpected ||= request.method() !== 'GET' || !allowed.has(request.url())
      || Object.values(request.headers()).some(containsMarker);
  });
  await context.routeWebSocket('**/*', (socket) => {
    unexpected = true;
    return socket.close();
  });
  await context.route('**/*', (route) => {
    const request = route.request();
    if (request.method() === 'GET' && allowed.has(request.url())) return route.continue();
    unexpected = true;
    return route.abort('blockedbyclient');
  });
  await context.setOffline(true);
  // Playwright routing can miss extension worker fetches. Attach before the
  // worker script starts so even the first model request is observed.
  const cdp = await context.newCDPSession(page);
  const modelFiles = new Set([prefix + weights, prefix + 'newmean/tokenizer.web.json']);
  const requested = new Set<string>();
  let acknowledgeNetwork!: (ok: boolean) => void;
  const workerReady = new Promise<boolean>((resolve) => { acknowledgeNetwork = resolve; });
  cdp.on('Target.attachedToTarget', ({ sessionId }) => {
    void cdp.send('Target.sendMessageToTarget', {
      sessionId, message: JSON.stringify({ id: 1, method: 'Network.enable' }),
    }).catch(() => { unexpected = true; acknowledgeNetwork(false); });
  });
  cdp.on('Target.receivedMessageFromTarget', ({ sessionId, message }) => {
    const event = JSON.parse(message);
    // The outer send only confirms forwarding. Wait for the worker's own reply
    // before allowing it to run or terminating it by editing the draft.
    if (event.id === 1) {
      acknowledgeNetwork(!event.error);
      if (!holdWorker && !event.error) {
        void cdp.send('Target.sendMessageToTarget', {
          sessionId, message: JSON.stringify({ id: 2, method: 'Runtime.runIfWaitingForDebugger' }),
        }).catch(() => { unexpected = true; });
      }
    }
    if (event.method === 'Network.requestWillBeSent') {
      const { method, url, headers } = event.params.request;
      unexpected ||= method !== 'GET' || !allowed.has(url) || containsMarker(JSON.stringify(headers));
      if (modelFiles.has(url)) requested.add(url);
    } else if (event.error || event.method === 'Network.webSocketCreated') {
      unexpected = true;
    }
  });
  await cdp.send('Target.setAutoAttach', {
    autoAttach: true, waitForDebuggerOnStart: true, flatten: false, filter: [{ type: 'worker' }],
  });
  const checkNetwork = () => {
    if (!holdWorker) expect(requested.size, 'local model and tokenizer requested').toBe(2);
    expect(unexpected, 'unexpected network activity').toBe(false);
    expect(logged, 'draft marker in console or uncaught errors').toBe(false);
  };
  return { workerReady, checkNetwork };
}

interface Panel {
  workerReady: Promise<boolean>;
  page: Page;
  form: Locator;
  field: Locator;
  scan: Locator;
  mask: Locator;
  state: () => Promise<string | null>;
}

const test = base.extend<{ missingWeights: boolean; holdWorker: boolean; panel: Panel }>({
  missingWeights: [false, { option: true }],
  holdWorker: [false, { option: true }],
  async panel({ playwright, missingWeights, holdWorker }, use) {
    const directory = await mkdtemp(join(tmpdir(), 'lovconf-ner-'));
    let context: BrowserContext | undefined;
    try {
      const extension = missingWeights ? join(directory, 'extension') : bundle;
      if (missingWeights) {
        await cp(bundle, extension, { recursive: true, filter: (src) => src !== join(bundle, weights) });
      }
      context = await playwright.chromium.launchPersistentContext(join(directory, 'profile'), extensionOptions(extension));
      const background = await extensionWorker(context);
      const prefix = `chrome-extension://${new URL(background.url()).hostname}/`;
      const page = await context.newPage();
      const { checkNetwork, workerReady } = await restrictNetwork(page, prefix, holdWorker);
      await page.goto(prefix + 'options.html');
      const form = page.getByTestId('check-panel');
      const field = form.locator('textarea');
      await expect(field).toBeEditable();
      await expect(field).toHaveAttribute('spellcheck', 'false');
      await expect(field).toHaveAttribute('autocomplete', 'off');
      const button = (name: string) => form.getByRole('button', { name, exact: true });
      await use({
        page, form, field, workerReady, scan: button('Проверить текст'), mask: button('Скрыть найденное'),
        state: () => form.getByRole('status').getAttribute('data-state'),
      });
      for (const marker of markers) {
        await checkCanaryPageStores(page, marker);
        expect(await hasCanaryInDom(page, marker, field)).toBe(false);
      }
      const persisted = await page.evaluate(async (needles) => {
        const storage = (globalThis as unknown as {
          chrome: { storage: Record<'local' | 'session' | 'sync', { get(key: null): Promise<unknown> }> };
        }).chrome.storage;
        const contents = JSON.stringify(await Promise.all([
          storage.local.get(null), storage.session.get(null), storage.sync.get(null),
        ]));
        return needles.some((marker) => contents.includes(marker));
      }, markers);
      expect(persisted, 'draft marker in extension storage').toBe(false);
      checkNetwork();
    } finally {
      try {
        await context?.close();
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    }
  },
});

test('NER build uses only packaged scripts, workers and connections under MV3', async () => {
  const manifest = JSON.parse(await readFile(join(bundle, 'manifest.json'), 'utf8'));
  expect(manifest).toMatchObject({
    manifest_version: 3,
    name: 'LovConf · NewMean',
    permissions: ['offscreen', 'storage'],
    options_ui: { page: 'options.html' },
    content_security_policy: {
      extension_pages: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; "
        + "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    },
  });
  const scripts: { matches: string[]; all_frames?: boolean; run_at: string }[] = manifest.content_scripts;
  expect(scripts.flatMap(script => script.matches).sort()).toEqual([
    'https://chat.deepseek.com/*', 'https://chat.qwen.ai/*', 'https://chatgpt.com/*',
    'https://claude.ai/*', 'https://grok.com/*',
  ]);
  expect(scripts.every(script => !script.all_frames && script.run_at === 'document_start')).toBe(true);
  expect(manifest.host_permissions).toBeUndefined();
  expect(manifest.web_accessible_resources).toBeUndefined();
});

test('offline options use the local model and mask UTF-16 ranges only on request', async ({ panel }) => {
  const { field, form, scan, mask, state, page } = panel;
  await field.fill(draft);
  const [worker] = await Promise.all([page.waitForEvent('worker'), scan.click()]);
  expect(worker.url().startsWith(new URL('.', page.url()).href)).toBe(true);
  await expect.poll(state, { timeout: 125_000 }).toBe('found');
  expect(await field.inputValue() === draft).toBe(true);
  for (const category of ['PERSON', 'EMAIL']) {
    expect(await form.locator(`[data-category="${category}"]`).isVisible()).toBe(true);
  }
  for (const marker of markers) expect(await hasCanaryInDom(page, marker, field)).toBe(false);
  await mask.click();
  await expect.poll(state).toBe('masked');
  expect(await field.inputValue() === '😀 Меня зовут [СКРЫТО], почта [СКРЫТО].').toBe(true);
  await form.getByRole('button', { name: 'Очистить', exact: true }).click();
  await expect.poll(state).toBe('idle');
  expect(await field.inputValue() === '').toBe(true);
  expect(await mask.count()).toBe(0);
});

test('long manual scan finds and masks a commercial fact in the last paragraph', async ({ panel }) => {
  const { field, form, scan, mask, state } = panel;
  // Enough distinct windows for the multi-worker path even on short tokenizations.
  const body = Array.from({ length: 720 }, (_, i) => 'Раздел ' + i + '.').join(' ');
  await field.fill(body + '\nКонфиденциально: наша маржа по контракту 37,25%.');
  await scan.click();
  await expect.poll(state, { timeout: 125_000 }).toBe('found');
  await expect(form.locator('[data-category="BUSINESS"]')).toBeVisible();
  await mask.click();
  const masked = await field.inputValue();
  expect(!masked.includes('37,25%') && masked.includes('[СКРЫТО]')).toBe(true);
});

test.describe('worker held before startup', () => {
  test.use({ holdWorker: true });
  test('editing a pending scan terminates its worker and invalidates the snapshot', async ({ panel }) => {
    const { field, page, scan, mask, state } = panel;
    await field.fill(draft);
    await Promise.all([page.waitForEvent('worker'), scan.click()]);
    expect(await panel.workerReady, 'worker acknowledged Network.enable').toBe(true);
    expect(await state()).toBe('busy');
    await field.fill('Новая редакция');
    await expect.poll(() => page.workers().length).toBe(0);
    expect(await state()).toBe('idle');
    expect(await field.inputValue() === 'Новая редакция').toBe(true);
    expect(await mask.count()).toBe(0);
    expect(await scan.isEnabled()).toBe(true);
  });
});

test.describe('bundle missing the local weights', () => {
  test.use({ missingWeights: true });
  test('shows an error and preserves the draft without partial masking', async ({ panel }) => {
    const { field, scan, mask, state } = panel;
    await field.fill(draft);
    await scan.click();
    await expect.poll(state, { timeout: 15_000 }).toBe('error');
    expect(await field.inputValue() === draft).toBe(true);
    expect(await mask.count()).toBe(0);
    expect(await scan.isEnabled()).toBe(true);
  });
});

test('the offline classifier can mask a second fact beyond a known business rule', async ({ panel }) => {
  const { field, form, scan, mask, state, page } = panel;
  const text = 'Конфиденциально: наша маржа по контракту 37,25%.\nНаш совет директоров одобрил продажу подразделения «Яхонт».';
  await field.fill(text);
  await scan.click();
  await expect.poll(state, { timeout: 125_000 }).toBe('found');
  await expect(form.locator('[data-category="BUSINESS"]')).toBeVisible();
  expect(await field.inputValue() === text).toBe(true);
  expect(await hasCanaryInDom(page, 'Яхонт', field)).toBe(false);
  await mask.click();
  expect(await field.inputValue() === '[СКРЫТО].\n[СКРЫТО]').toBe(true);
});

test('semantic review masks the full disclosure in the local panel', async ({ panel }) => {
  const { field, form, scan, mask, state, page } = panel;
  await field.fill(semantic);
  await scan.click();
  await expect.poll(state, { timeout: 125_000 }).toBe('found');
  await expect(form.locator('[data-category="BUSINESS"]')).toBeVisible();
  expect(await hasCanaryInDom(page, 'Факела', field)).toBe(false);
  await mask.click();
  expect(await field.inputValue() === '[СКРЫТО]').toBe(true);
});

test('CatBoost masks the unnormalized phrase without touching the next line', async ({ panel }) => {
  const { field, form, scan, mask, state } = panel;
  await field.fill('С «Иволгой» сошлись на полтора ляма за партию.\nСпасибо.');
  await scan.click();
  await expect.poll(state, { timeout: 125_000 }).toBe('found');
  await expect(form.locator('[data-category="BUSINESS"]')).toBeVisible();
  await mask.click();
  expect(await field.inputValue() === '[СКРЫТО]\nСпасибо.').toBe(true);
});
