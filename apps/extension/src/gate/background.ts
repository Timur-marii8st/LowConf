import { parseAuditEvent, parsePolicy, type Policy } from '@lovconf/contracts';
import { sites, type Site } from '../adapters/experimental/sites';
import { DEFAULT_POLICY } from '@lovconf/policy';
import { browser, type Browser } from 'wxt/browser';
import { getLocalAuditController } from '../audit';
import { hasFields, policyPort, type PolicyMessage, type SettingsState } from './protocol';

const policyKey = 'lovconf.policy';
const updateTimeoutMs = 2_000;
type Port = Browser.runtime.Port;
type Sender = Browser.runtime.MessageSender;

function contentProvider(sender: Sender | undefined, experimental: boolean): Site | undefined {
  if (sender?.id !== browser.runtime.id || sender.frameId !== 0 || !sender.url || sender.tab?.id === undefined) return;
  let origin: string;
  try {
    const url = new URL(sender.url);
    if (url.protocol !== 'https:' || url.username || url.password) return;
    origin = url.origin;
  } catch {
    return;
  }
  if (sender.origin !== origin) return;
  if (origin === 'https://chatgpt.com') return 'chatgpt';
  if (origin === 'https://claude.ai') return 'claude';
  if (experimental) {
    for (const id of Object.keys(sites) as (keyof typeof sites)[]) if (sites[id] === origin) return id;
  }
}

interface Suspension {
  readonly revision: string;
  readonly waiting: Set<Port>;
  readonly resolve: (acknowledged: boolean) => void;
}

type Predict = (ids: unknown) => Promise<number[]>;
export function startBackground(infer?: Predict, parallel?: {
  acceptParallelPort(port: Port): boolean;
  inferParallel: Predict;
}, semantic?: (ids: unknown) => Promise<'raise' | 'keep' | 'lower'>): void {
  const audit = getLocalAuditController();
  const trustedStorage = Promise.resolve()
    .then(() => browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }))
    .then(() => true, () => false);
  const clients = new Set<Port>();
  let currentPolicy: Policy | null = null;
  let suspension: Suspension | undefined;
  let queued = Promise.resolve();

  function enqueue<T>(operation: () => Promise<T>): Promise<T | undefined> {
    const result = queued.then(operation).catch(() => undefined);
    queued = result.then(() => undefined);
    return result;
  }

  function acknowledge(port: Port): void {
    if (suspension?.waiting.delete(port) && suspension.waiting.size === 0) suspension.resolve(true);
  }

  function send(port: Port, message: PolicyMessage): void {
    try {
      port.postMessage(message);
    } catch {
      // Delivery failure leaves the renderer's policy unknown. Keep it registered
      // until an actual disconnect, including for any later save attempt.
      if (suspension?.waiting.has(port)) suspension.resolve(false);
    }
  }

  function publish(): void {
    for (const port of clients) send(port, { type: 'POLICY', policy: currentPolicy });
  }

  async function loadPolicy(initialize = false): Promise<void> {
    let next: Policy | null = null;
    try {
      if (await trustedStorage) {
        const stored = await browser.storage.local.get(policyKey);
        if (initialize && !Object.hasOwn(stored, policyKey)) {
          await browser.storage.local.set({ [policyKey]: DEFAULT_POLICY });
          next = DEFAULT_POLICY;
        } else {
          const parsed = parsePolicy(stored[policyKey]);
          if (parsed.ok) next = parsed.value;
        }
      }
    } finally {
      // Both values are validated policies or null. A redundant storage notification
      // must not dismiss a new dialog opened after the saved revision was published.
      if (JSON.stringify(currentPolicy) !== JSON.stringify(next)) {
        currentPolicy = next;
        publish();
      }
    }
  }

  async function savePolicy(rules: unknown): Promise<boolean> {
    const revision = crypto.randomUUID();
    const parsed = parsePolicy({ schemaVersion: 1, revision, rules });
    if (!parsed.ok) return false;

    // Revoke pending choices in every connected composer before persisting a new
    // revision. New ports stay suspended until the write either succeeds or fails.
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const acknowledged = await new Promise<boolean>((resolve) => {
        suspension = { revision, waiting: new Set(clients), resolve };
        if (!clients.size) resolve(true);
        timeout = setTimeout(() => resolve(false), updateTimeoutMs);
        for (const port of clients) send(port, { type: 'SUSPEND', revision });
      });
      if (!acknowledged) return false;
      try {
        await browser.storage.local.set({ [policyKey]: parsed.value });
      } catch {
        currentPolicy = null;
        return false;
      }
      currentPolicy = parsed.value;
      return true;
    } finally {
      clearTimeout(timeout);
      suspension = undefined;
      publish();
    }
  }

  browser.runtime.onConnect.addListener((port) => {
    if (parallel?.acceptParallelPort(port)) return;
    if (port.name !== policyPort || !contentProvider(port.sender, !!infer)) {
      port.disconnect();
      return;
    }
    clients.add(port);
    port.onDisconnect.addListener(() => {
      clients.delete(port);
      acknowledge(port);
    });
    port.onMessage.addListener((input: unknown) => {
      if (suspension && hasFields(input, 'type', 'revision') &&
          input.type === 'SUSPENDED' && input.revision === suspension.revision) acknowledge(port);
    });
    send(port, { type: 'POLICY', policy: suspension ? null : currentPolicy });
  });

  browser.runtime.onMessage.addListener((input: unknown, sender, respond) => {
    if (sender.id !== browser.runtime.id) return;
    if (infer &&
        hasFields(input, 'type', 'ids', 'revision') &&
        (input.type === 'NER_WINDOW' || input.type === 'NER_PARALLEL' || input.type === 'SEMANTIC_WINDOW')) {
      if (!contentProvider(sender, true) || !currentPolicy || suspension || input.revision !== currentPolicy.revision) return;
      const policy = currentPolicy;
      const predict = input.type === 'SEMANTIC_WINDOW' ? semantic :
        input.type === 'NER_PARALLEL' ? parallel?.inferParallel : infer;
      if (!predict) return;
      void predict(input.ids).then(
        result => respond(!suspension && currentPolicy === policy ? result : null),
        () => respond(null),
      );
      return true;
    }
    if (hasFields(input, 'type', 'event') && input.type === 'AUDIT') {
      const provider = contentProvider(sender, false);
      const event = parseAuditEvent(input.event);
      if (!provider || event?.provider !== provider) return;
      void trustedStorage.then((trusted) => trusted ? audit.record(event) : undefined)
        .then(() => respond(true), () => respond(false));
      return true;
    }
    if (sender.url !== browser.runtime.getURL('/options.html')) return;

    const read = hasFields(input, 'type') && input.type === 'READ_SETTINGS';
    const save = hasFields(input, 'type', 'rules') && input.type === 'SAVE_POLICY' ? input.rules : undefined;
    const enable = hasFields(input, 'type', 'enabled') && input.type === 'SET_AUDIT' && typeof input.enabled === 'boolean'
      ? input.enabled : undefined;
    const clear = hasFields(input, 'type') && input.type === 'CLEAR_AUDIT';
    if (!read && save === undefined && enable === undefined && !clear) return;

    void enqueue(async (): Promise<SettingsState | null> => {
      if (!await trustedStorage) return null;
      if (save !== undefined && !await savePolicy(save)) return null;
      const auditSettings = clear ? await audit.clear()
        : enable !== undefined ? await audit.setEnabled(enable) : await audit.readSettings();
      if (!auditSettings && (clear || enable !== undefined)) return null;
      return { policy: currentPolicy, audit: auditSettings ?? null };
    }).then((result) => respond(result ?? null));
    return true;
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.hasOwn(changes, policyKey)) void enqueue(loadPolicy);
  });
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void enqueue(() => loadPolicy(true));
  });
  void enqueue(loadPolicy);
}
