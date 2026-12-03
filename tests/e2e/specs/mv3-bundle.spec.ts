import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base } from '@playwright/test';
import type { BrowserContext, CDPSession, Worker } from '@playwright/test';
import { readFixtureSubmissions } from '../fixture-harness';
import { checkCanaryPageStores, hasCanaryInDom } from './canary-observations';

const bundlePath = fileURLToPath(new URL('../../../apps/extension/.output/chrome-mv3/', import.meta.url));
const canaryMarker = 'LOVCONF_FIXTURE_A12_CANARY_20261203';
const canaryDraft = `password=${canaryMarker}`;
const providers = ['chatgpt', 'claude'] as const;
const degradedLabel = 'ЛовКонф: проверка отправки недоступна';
const origins = { chatgpt: 'https://chatgpt.com', claude: 'https://claude.ai' };
const files = new Map(
  providers.flatMap((provider) => [
    [`${origins[provider]}/`, { name: `${provider}.html`, type: 'text/html' }],
    [`${origins[provider]}/fixture.js`, { name: 'fixture.js', type: 'text/javascript' }],
  ]),
);

interface Observation {
  readonly logs: boolean[];
  readonly requests: boolean[];
  readonly unexpectedRequests: boolean[];
  workerRequests: number;
  workerBlocks: number;
  monitorErrors: number;
}

// Generic context routing sees page traffic. Attach to Chromium's extension
// worker target as well, since these requests need not appear in that stream.
async function observeExtensionWorker(context: BrowserContext, worker: Worker, observed: Observation) {
  const cdp = await context.newCDPSession(context.pages()[0]);
  const { targetInfos } = await cdp.send('Target.getTargets');
  const target = targetInfos.find(({ url }) => url === worker.url());
  if (!target) throw new Error('Extension worker unavailable as a CDP target');
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: false });
  let commandId = 0;
  const pending = new Map<number, (ok: boolean) => void>();

  async function send(method: string, params = {}) {
    const id = ++commandId;
    const completion = new Promise<boolean>((resolve) => { pending.set(id, resolve); });
    await cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) });
    if (!await completion) throw new Error(`Worker CDP command failed: ${method}`);
  }

  cdp.on('Target.receivedMessageFromTarget', (message) => {
    if (message.sessionId !== sessionId) return;
    const event = JSON.parse(message.message);
    if (typeof event.id === 'number') {
      pending.get(event.id)?.(!event.error);
      pending.delete(event.id);
    } else if (event.method === 'Fetch.requestPaused') {
      observed.workerBlocks += 1;
      void send('Fetch.failRequest', { requestId: event.params.requestId, errorReason: 'BlockedByClient' })
        .catch(() => { observed.monitorErrors += 1; });
    } else if (event.method === 'Network.requestWillBeSent' || event.method === 'Network.webSocketCreated') {
      observed.workerRequests += 1;
      observed.requests.push(JSON.stringify(event.params).includes(canaryMarker));
    } else if (event.method === 'Runtime.consoleAPICalled' || event.method === 'Runtime.exceptionThrown') {
      observed.logs.push(JSON.stringify(event.params).includes(canaryMarker));
    }
  });

  await send('Network.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await send('Runtime.enable');
}

interface BundleContext {
  readonly context: BrowserContext;
  readonly worker: Worker;
  readonly id: string;
  readonly observed: Observation;
}

const test = base.extend<{ mv3: BundleContext }>({
  async mv3({ playwright }, use) {
    const profile = await mkdtemp(join(tmpdir(), 'lovconf-a12-'));
    let context: BrowserContext | undefined;
    try {
      context = await playwright.chromium.launchPersistentContext(profile, {
        ...(process.env.LOVCONF_CHROMIUM_PATH ? { executablePath: process.env.LOVCONF_CHROMIUM_PATH } : {}),
        args: [
          `--disable-extensions-except=${bundlePath}`,
          `--load-extension=${bundlePath}`,
          '--disable-background-networking',
          '--disable-quic',
          '--disable-sync',
          '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
          '--host-resolver-rules=MAP * ~NOTFOUND',
          '--proxy-server=http://127.0.0.1:9',
          '--proxy-bypass-list=<-loopback>',
        ],
      });
      const observed: Observation = {
        logs: [], requests: [], unexpectedRequests: [], workerRequests: 0, workerBlocks: 0, monitorErrors: 0,
      };
      const rememberLog = (value: string) => observed.logs.push(value.includes(canaryMarker));
      context.on('console', (message) => rememberLog(message.text()));
      context.on('weberror', (error) => rememberLog(error.error().message));
      const worker = context.serviceWorkers().find((worker) => worker.url().endsWith('/background.js'))
        ?? await context.waitForEvent('serviceworker', (worker) => worker.url().endsWith('/background.js'));
      await observeExtensionWorker(context, worker, observed);
      const activeContext = context;
      activeContext.on('serviceworker', (replacement) => {
        void observeExtensionWorker(activeContext, replacement, observed)
          .catch(() => { observed.monitorErrors += 1; });
      });
      const id = new URL(worker.url()).hostname;
      const extensionPrefix = `chrome-extension://${id}/`;
      const extensionAssets = new Set((await readdir(bundlePath, { recursive: true }))
        .map((asset) => extensionPrefix + asset));
      const requestAllowed = (method: string, url: string) =>
        method === 'GET' && (files.has(url) || extensionAssets.has(url));
      context.on('request', (request) => {
        observed.requests.push(
          request.url().includes(canaryMarker) || (request.postData()?.includes(canaryMarker) ?? false)
          || Object.values(request.headers()).some((value) => value.includes(canaryMarker)),
        );
        if (!requestAllowed(request.method(), request.url())) observed.unexpectedRequests.push(true);
      });
      await context.routeWebSocket('**/*', (socket) => {
        observed.requests.push(socket.url().includes(canaryMarker));
        observed.unexpectedRequests.push(true);
        socket.close();
      });
      await context.route('**/*', async (route) => {
        const request = route.request();
        if (!requestAllowed(request.method(), request.url())) {
          await route.abort('blockedbyclient');
          return;
        }
        const fixture = files.get(request.url());
        if (fixture) {
          await route.fulfill({
            path: fileURLToPath(new URL(`../fixtures/${fixture.name}`, import.meta.url)),
            contentType: `${fixture.type}; charset=utf-8`,
          });
          return;
        }
        await route.continue();
      });
      // HTTPS documents are fulfilled by Playwright locally. Everything else stays offline.
      await context.setOffline(true);
      await use({ context, worker, id, observed });
    } finally {
      try {
        await context?.close();
      } finally {
        await rm(profile, { recursive: true, force: true });
      }
    }
  },
});

function settingsPage({ context, id }: BundleContext) {
  return context.newPage().then(async (page) => {
    await page.goto(`chrome-extension://${id}/options.html`);
    return page;
  });
}

function checkNoCanary(observed: Observation) {
  expect(observed.logs.includes(true), 'canary in console or uncaught errors').toBe(false);
  expect(observed.requests.includes(true), 'canary in request URL/body/headers or WebSocket URL').toBe(false);
  expect(observed.unexpectedRequests, 'request outside the exact GET fixture and extension allowlist').toHaveLength(0);
  expect(observed.workerRequests, 'network attempt in the extension service worker').toBe(0);
  expect(observed.workerBlocks, 'blocked network attempt in the extension service worker').toBe(0);
  expect(observed.monitorErrors, 'extension service worker monitor error').toBe(0);
}

test('production MV3 manifest grants only storage and exact top-level provider matches', async () => {
  const manifest: unknown = JSON.parse(await readFile(join(bundlePath, 'manifest.json'), 'utf8'));
  expect(manifest).toEqual({
    manifest_version: 3,
    name: 'LovConf',
    description: 'Локальная проверка черновиков перед отправкой',
    version: '0.0.1',
    permissions: ['storage'],
    background: { service_worker: 'background.js' },
    options_ui: { open_in_tab: false, page: 'options.html' },
    content_scripts: providers.map((provider) => ({
      matches: [`${origins[provider]}/*`],
      all_frames: false,
      run_at: 'document_start',
      js: [`content-scripts/${provider}.js`],
    })),
  });
  const html = await readFile(join(bundlePath, 'options.html'), 'utf8');
  expect(html).toMatch(/<script type="module"[^>]+src="\/?chunks\/[^"]+\.js"/);
  expect(html).toMatch(/<link[^>]+href="\/?assets\/[^"]+\.css"/);
  for (const provider of providers) {
    const script = await readFile(join(bundlePath, 'content-scripts', `${provider}.js`), 'utf8');
    expect(script.includes('lovconfTestGate'), 'fixture gate seam in production').toBe(false);
  }
});

test('installed MV3 options boot under default CSP and block inline scripts and eval', async ({ mv3 }) => {
  const options = await settingsPage(mv3);
  await expect(options.getByRole('heading', { name: 'Настройки ЛовКонф' })).toBeVisible();
  await expect(options.getByRole('checkbox', { name: 'Вести журнал' })).toBeEnabled();
  const cdp = await mv3.context.newCDPSession(options);
  const inlineBlocked = await options.evaluate(async () => {
    const violation = new Promise<boolean>((resolve) => {
      document.addEventListener('securitypolicyviolation', (event) => {
        resolve(event.blockedURI === 'inline' && event.effectiveDirective === 'script-src-elem');
      }, { once: true });
    });
    const timer = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 1_000));
    const script = document.createElement('script');
    script.textContent = 'document.body.dataset.inlineCspProbe = "executed"';
    document.head.append(script);
    return await Promise.race([violation, timer]) && !document.body.dataset.inlineCspProbe;
  });
  expect(inlineBlocked).toBe(true);
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: 'try { globalThis.eval("42"); false } catch (error) { error.name === "EvalError" }',
    allowUnsafeEvalBlockedByCSP: false,
    returnByValue: true,
  });
  expect(result.value).toBe(true);
  checkNoCanary(mv3.observed);
});

for (const provider of providers) {
  test(`installed MV3 reports DEGRADED and leaves the ${provider} fixture path ungated`, async ({ mv3 }) => {
    const page = await mv3.context.newPage();
    await page.goto(`${origins[provider]}/`);
    await expect(page.getByRole('status', { name: 'Статус проверки ЛовКонф' })).toHaveText(degradedLabel);
    const composer = page.getByRole('textbox', { name: 'Message' });
    await composer.fill(canaryDraft);
    expect(await hasCanaryInDom(page, canaryMarker)).toBe(true);
    expect(await hasCanaryInDom(page, canaryMarker, composer)).toBe(false);
    await page.getByRole('button', { name: 'Send' }).click();
    const locallySubmitted = await readFixtureSubmissions(page);
    expect(locallySubmitted.length === 1 && locallySubmitted[0] === canaryDraft).toBe(true);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await hasCanaryInDom(page, canaryMarker, composer)).toBe(false);
    await checkCanaryPageStores(page, canaryMarker);
    checkNoCanary(mv3.observed);
  });
}

async function contentContext(mv3: BundleContext) {
  const page = await mv3.context.newPage();
  const cdp = await mv3.context.newCDPSession(page);
  let contextId: number | undefined;
  cdp.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.name === 'LovConf') contextId = context.id;
  });
  await cdp.send('Runtime.enable');
  await page.goto(`${origins.chatgpt}/`);
  await expect(page.getByRole('status')).toHaveText(degradedLabel);
  await expect.poll(() => contextId !== undefined).toBe(true);
  return { page, cdp, contextId };
}

async function contentEvaluate(cdp: CDPSession, contextId: number | undefined, expression: string) {
  const execution = await cdp.send('Runtime.evaluate', { contextId, expression, awaitPromise: true, returnByValue: true });
  expect(execution.exceptionDetails === undefined).toBe(true);
  return execution.result.value;
}

async function readExtensionStorage(worker: Worker) {
  return worker.evaluate(async () => {
    const api = (globalThis as unknown as {
      chrome: { storage: Record<'local' | 'session' | 'sync', { get(key: null): Promise<Record<string, unknown>> }> };
    }).chrome.storage;
    const [local, session, sync] = await Promise.all([api.local.get(null), api.session.get(null), api.sync.get(null)]);
    return { local, session, sync };
  });
}

test('installed MV3 audit defaults off, opts in to exact counters, clears and disables', async ({ mv3 }) => {
  const options = await settingsPage(mv3);
  const enabled = options.getByRole('checkbox', { name: 'Вести журнал' });
  await expect(enabled).toBeEnabled();
  await expect(enabled).not.toBeChecked();

  const { page, cdp, contextId } = await contentContext(mv3);
  await page.getByRole('textbox', { name: 'Message' }).fill(canaryDraft);
  const trustedStorage = await contentEvaluate(cdp, contextId,
    'chrome.storage.local.get(null).then(() => false, () => true)');
  expect(trustedStorage, 'extension storage is inaccessible from content scripts').toBe(true);

  // The disabled production adapters never dispatch audit decisions. Inject only
  // a strict DTO into the real content-script context to exercise its MV3 receiver.
  const event = { type: 'AUDIT', event: { provider: 'chatgpt', outcome: 'BLOCKED', categories: ['PASSWORD'] } };
  const emit = (message: typeof event) => contentEvaluate(cdp, contextId,
    `chrome.runtime.sendMessage(${JSON.stringify(message)})`);
  const blockedRow = options.getByRole('row', { name: /Заблокированные попытки/ });
  await expect(blockedRow).toHaveText('Заблокированные попытки00');
  expect(await emit(event)).toBe(true);
  expect(Object.keys((await readExtensionStorage(mv3.worker)).local)).toEqual(['lovconf.policy']);

  await enabled.check();
  await expect(options.getByRole('status')).toHaveText('Настройка журнала сохранена.');
  expect(await emit(event)).toBe(true);
  // A strictly schema-invalid DTO containing a canary must not be persisted.
  const invalid = { ...event, event: { ...event.event, extra: canaryMarker } };
  expect(await emit(invalid)).toBeUndefined();
  await options.getByRole('button', { name: 'Обновить счётчики' }).click();
  await expect(blockedRow).toHaveText('Заблокированные попытки10');

  const stored = await readExtensionStorage(mv3.worker);
  expect(JSON.stringify(stored).includes(canaryMarker), 'canary in extension storage').toBe(false);
  const emptyOutcomes = { ALLOWED: 0, WARN_CONFIRMED: 0, MASK_APPLIED: 0, BLOCKED: 0, CANCELLED: 0,
    CHECK_FAILED: 0, DISPATCH_FAILED: 0 };
  expect(Object.keys(stored.local).sort()).toEqual(['lovconf.audit', 'lovconf.policy']);
  expect(stored.local['lovconf.audit']).toEqual({
    enabled: true,
    aggregates: {
      outcomes: { chatgpt: { ...emptyOutcomes, BLOCKED: 1 }, claude: emptyOutcomes },
      categories: {
        API_TOKEN: 0, PRIVATE_KEY: 0, PASSWORD: 1, EMAIL: 0, PHONE: 0,
        INN: 0, PASSPORT_RU: 0, INTERNAL_HOST: 0,
      },
    },
  });
  expect(stored.session).toEqual({});
  expect(stored.sync).toEqual({});

  await options.getByRole('button', { name: 'Очистить счётчики' }).click();
  await expect(options.getByRole('status')).toHaveText('Счётчики очищены.');
  await expect(blockedRow).toHaveText('Заблокированные попытки00');
  await expect(enabled).toBeChecked();
  await enabled.uncheck();
  await expect(options.getByRole('status')).toHaveText('Настройка журнала сохранена.');
  expect(await emit(event)).toBe(true);
  await options.getByRole('button', { name: 'Обновить счётчики' }).click();
  await expect(enabled).not.toBeChecked();
  await expect(blockedRow).toHaveText('Заблокированные попытки00');

  await checkCanaryPageStores(page, canaryMarker);
  await checkCanaryPageStores(options, canaryMarker);
  expect(JSON.stringify(await readExtensionStorage(mv3.worker)).includes(canaryMarker)).toBe(false);
  checkNoCanary(mv3.observed);
});

test('installed MV3 updates policy through options while both provider tabs stay degraded', async ({ mv3 }) => {
  const pages = await Promise.all(providers.map(async (provider) => {
    const page = await mv3.context.newPage();
    await page.goto(`${origins[provider]}/`);
    await expect(page.getByRole('status')).toHaveText(degradedLabel);
    return page;
  }));
  const options = await settingsPage(mv3);
  const control = options.getByLabel('Внутренние адреса');
  await expect(control).toHaveValue('WARN');
  await control.selectOption('BLOCK');
  await options.getByRole('button', { name: 'Сохранить правила' }).click();
  await expect(options.getByRole('status')).toHaveText('Правила сохранены.');
  expect((await readExtensionStorage(mv3.worker)).local['lovconf.policy']).toMatchObject({
    schemaVersion: 1,
    revision: expect.stringMatching(/^[0-9a-f-]{36}$/),
    rules: { INTERNAL_HOST: 'BLOCK' },
  });
  await options.reload();
  await expect(control).toHaveValue('BLOCK');
  for (const page of pages) await expect(page.getByRole('status')).toHaveText(degradedLabel);
  checkNoCanary(mv3.observed);
});

test('installed MV3 harness captures and rejects an explicit service worker egress probe', async ({ mv3 }) => {
  const probe = 'https://outside-fixture.invalid/worker-egress-probe';
  const denied = await mv3.worker.evaluate(async (url) => {
    try {
      await fetch(url);
      return false;
    } catch {
      return true;
    }
  }, probe);
  expect(denied).toBe(true);
  await expect.poll(() => mv3.observed.workerRequests).toBe(1);
  expect(mv3.observed.workerBlocks).toBe(1);
  expect(mv3.observed.monitorErrors).toBe(0);
  expect(mv3.observed.requests.includes(true)).toBe(false);
});

test('installed MV3 harness counts and rejects POST to an allowlisted GET URL', async ({ mv3 }) => {
  const page = await mv3.context.newPage();
  await page.goto(`${origins.chatgpt}/`);
  checkNoCanary(mv3.observed);
  const responses = await page.evaluate(async () => {
    const allowed = await fetch('/fixture.js').then((response) => response.ok);
    const rejected = await fetch('/fixture.js', { method: 'POST' }).then(() => false, () => true);
    return { allowed, rejected };
  });
  expect(responses).toEqual({ allowed: true, rejected: true });
  expect(mv3.observed.unexpectedRequests).toHaveLength(1);
});
