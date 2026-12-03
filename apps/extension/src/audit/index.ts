import type { Kind, ProviderId } from '@lovconf/contracts';
import { browser } from 'wxt/browser';
import { parseAuditEvent } from '../ports';
import type { AuditEvent, AuditOutcome, AuditSink } from '../ports';

const storageKey = 'lovconf.audit';

export interface AuditAggregates {
  readonly outcomes: Readonly<Record<ProviderId, Readonly<Record<AuditOutcome, number>>>>;
  readonly categories: Readonly<Record<Kind, number>>;
}

export interface AuditSettings {
  readonly enabled: boolean;
  readonly aggregates: AuditAggregates;
}

export interface AuditStorage {
  read(): Promise<unknown>;
  write(settings: AuditSettings): Promise<void>;
}

export interface AuditController extends AuditSink {
  record(input: unknown): Promise<void>;
  readSettings(): Promise<AuditSettings | undefined>;
  setEnabled(enabled: boolean): Promise<AuditSettings | undefined>;
  clear(): Promise<AuditSettings | undefined>;
}

const emptyOutcomes: Readonly<Record<AuditOutcome, number>> = {
  ALLOWED: 0,
  WARN_CONFIRMED: 0,
  MASK_APPLIED: 0,
  BLOCKED: 0,
  CANCELLED: 0,
  CHECK_FAILED: 0,
  DISPATCH_FAILED: 0,
};

const emptyCategories: Readonly<Record<Kind, number>> = {
  API_TOKEN: 0,
  PRIVATE_KEY: 0,
  PASSWORD: 0,
  EMAIL: 0,
  PHONE: 0,
  INN: 0,
  PASSPORT_RU: 0,
  INTERNAL_HOST: 0,
};

function emptySettings(enabled: boolean): AuditSettings {
  return {
    enabled,
    aggregates: {
      outcomes: { chatgpt: { ...emptyOutcomes }, claude: { ...emptyOutcomes } },
      categories: { ...emptyCategories },
    },
  };
}

function hasDataFields(input: unknown, fields: readonly string[]): input is Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Reflect.ownKeys(input).length !== fields.length) {
    return false;
  }
  return fields.every((field) => {
    const descriptor = Object.getOwnPropertyDescriptor(input, field);
    return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
  });
}

function parseCounters<Key extends string>(
  input: unknown,
  template: Readonly<Record<Key, number>>,
): Record<Key, number> | undefined {
  const keys = Object.keys(template) as Key[];
  if (!hasDataFields(input, keys)) return undefined;

  const counters: Record<Key, number> = { ...template };
  for (const key of keys) {
    const count = input[key];
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) return undefined;
    counters[key] = count;
  }
  return counters;
}

function parseSettings(input: unknown): AuditSettings | undefined {
  if (!hasDataFields(input, ['enabled', 'aggregates']) || typeof input.enabled !== 'boolean') {
    return undefined;
  }
  const { aggregates, enabled } = input;
  if (!hasDataFields(aggregates, ['outcomes', 'categories'])) return undefined;

  const { outcomes } = aggregates;
  if (!hasDataFields(outcomes, ['chatgpt', 'claude'])) return undefined;

  const chatgpt = parseCounters(outcomes.chatgpt, emptyOutcomes);
  const claude = parseCounters(outcomes.claude, emptyOutcomes);
  const categories = parseCounters(aggregates.categories, emptyCategories);
  if (!chatgpt || !claude || !categories) return undefined;

  return { enabled, aggregates: { outcomes: { chatgpt, claude }, categories } };
}

function increment(count: number): number {
  return Math.min(count + 1, Number.MAX_SAFE_INTEGER);
}

function countEvent(aggregates: AuditAggregates, event: AuditEvent): AuditAggregates {
  const { provider, outcome } = event;
  const categories = { ...aggregates.categories };
  for (const category of new Set(event.categories)) categories[category] = increment(categories[category]);

  const outcomes = { ...aggregates.outcomes[provider] };
  outcomes[outcome] = increment(outcomes[outcome]);
  return { outcomes: { ...aggregates.outcomes, [provider]: outcomes }, categories };
}

/** Use one controller for all reads and writes to a given storage key. */
export function createAuditController(storage: AuditStorage): AuditController {
  let pending = Promise.resolve();

  function enqueue<T>(operation: () => Promise<T>): Promise<T | undefined> {
    const result = pending.then(operation).catch(() => undefined);
    pending = result.then(() => undefined);
    return result;
  }

  async function readStoredSettings(): Promise<AuditSettings | undefined> {
    const stored = await storage.read();
    return stored === undefined ? emptySettings(false) : parseSettings(stored);
  }

  return {
    async record(input) {
      const event = parseAuditEvent(input);
      if (!event) return;

      await enqueue(async () => {
        const settings = await readStoredSettings();
        if (!settings?.enabled) return;
        await storage.write({ enabled: true, aggregates: countEvent(settings.aggregates, event) });
      });
    },
    readSettings() {
      return enqueue(readStoredSettings);
    },
    async setEnabled(enabled) {
      if (typeof enabled !== 'boolean') return undefined;
      return enqueue(async () => {
        const previous = await readStoredSettings();
        if (previous?.enabled === enabled) return previous;

        const settings = previous ? { ...previous, enabled } : emptySettings(enabled);
        await storage.write(settings);
        return settings;
      });
    },
    clear() {
      return enqueue(async () => {
        const previous = await readStoredSettings();
        const settings = emptySettings(previous?.enabled ?? false);
        await storage.write(settings);
        return settings;
      });
    },
  };
}

let localController: AuditController | undefined;

/** The extension background owns the local storage controller. */
export function getLocalAuditController(): AuditController {
  return localController ??= createAuditController({
    async read() {
      const items = await browser.storage.local.get(storageKey);
      return items[storageKey];
    },
    async write(settings) {
      await browser.storage.local.set({ [storageKey]: settings });
    },
  });
}

/** Content scripts supply a transport to the background. The default is for background callers. */
export function createAuditSink(send?: AuditSink['record']): AuditSink {
  return {
    async record(input) {
      const event = parseAuditEvent(input);
      if (!event) return;

      try {
        const record = send ?? getLocalAuditController().record;
        await record(event);
      } catch {
        // Audit failures never propagate to the gate.
      }
    },
  };
}
