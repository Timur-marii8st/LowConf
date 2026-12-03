import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import type { AuditEvent } from '../ports';
import { createAuditController, createAuditSink, getLocalAuditController } from './index';
import type { AuditSettings, AuditStorage } from './index';

vi.mock('wxt/browser', () => ({
  browser: { storage: { local: { get: vi.fn(), set: vi.fn() } } },
}));

const event = {
  provider: 'chatgpt',
  outcome: 'BLOCKED',
  categories: ['EMAIL', 'EMAIL', 'API_TOKEN'],
} as const satisfies AuditEvent;

function memoryStorage(initial?: unknown) {
  let stored = structuredClone(initial);
  return {
    read: vi.fn(async () => structuredClone(stored)),
    write: vi.fn(async (settings: AuditSettings) => {
      stored = structuredClone(settings);
    }),
  } satisfies AuditStorage;
}

describe('audit controller', () => {
  it('starts disabled and writes only after opt-in', async () => {
    const storage = memoryStorage();
    const controller = createAuditController(storage);

    expect(await controller.readSettings()).toMatchObject({ enabled: false });
    await controller.record(event);
    await controller.setEnabled(false);
    expect(storage.write).not.toHaveBeenCalled();

    await controller.setEnabled(true);
    await controller.record(event);
    await controller.record({ provider: 'claude', outcome: 'ALLOWED', categories: [] });
    const restarted = createAuditController(storage);
    const settings = await restarted.readSettings();
    expect(settings).toMatchObject({
      enabled: true,
      aggregates: {
        outcomes: { chatgpt: { BLOCKED: 1, ALLOWED: 0 }, claude: { BLOCKED: 0, ALLOWED: 1 } },
        categories: { EMAIL: 1, API_TOKEN: 1, PASSWORD: 0 },
      },
    });
    expect(Object.keys(settings ?? {})).toEqual(['enabled', 'aggregates']);
    expect(Object.keys(settings?.aggregates ?? {})).toEqual(['outcomes', 'categories']);

    const disabled = await restarted.setEnabled(false);
    storage.write.mockClear();
    await restarted.record(event);
    expect(storage.write).not.toHaveBeenCalled();
    expect(disabled?.aggregates).toEqual(settings?.aggregates);
  });

  it('rejects invalid providers, outcomes, categories and extra fields before accessing storage', async () => {
    const storage = memoryStorage();
    const controller = createAuditController(storage);
    await controller.setEnabled(true);
    storage.read.mockClear();
    storage.write.mockClear();

    const invalidEvents = [
      { ...event, provider: 'synthetic-only' },
      { ...event, outcome: 'DELIVERED' },
      { ...event, categories: ['SYNTHETIC_ONLY'] },
      Object.defineProperty({ ...event }, 'eventId', { value: 'synthetic-only' }),
      { ...event, categories: Object.assign(['EMAIL'], { span: [0, 1] }) },
      ...['text', 'hash', 'url', 'span', 'sessionId', 'timestamp'].map((field) => ({
        ...event,
        [field]: 'synthetic-only',
      })),
    ];
    await Promise.all(invalidEvents.map((input) => controller.record(input)));

    expect(storage.read).not.toHaveBeenCalled();
    expect(storage.write).not.toHaveBeenCalled();
  });

  it('preserves every concurrent increment and orders clear, disable and reads with records', async () => {
    const controller = createAuditController(memoryStorage());
    await controller.setEnabled(true);

    await Promise.all(Array.from({ length: 60 }, () => controller.record(event)));
    expect(await controller.readSettings()).toMatchObject({
      aggregates: { outcomes: { chatgpt: { BLOCKED: 60 } }, categories: { EMAIL: 60, API_TOKEN: 60 } },
    });

    const [, cleared, , observed, disabled] = await Promise.all([
      controller.record(event),
      controller.clear(),
      controller.record(event),
      controller.readSettings(),
      controller.setEnabled(false),
      controller.record(event),
    ]);
    expect(cleared).toMatchObject({ enabled: true, aggregates: { categories: { EMAIL: 0 } } });
    expect(observed).toMatchObject({ enabled: true, aggregates: { categories: { EMAIL: 1 } } });
    expect(disabled).toMatchObject({ enabled: false, aggregates: { categories: { EMAIL: 1 } } });
    expect(await controller.readSettings()).toEqual(disabled);
    expect(await controller.clear()).toMatchObject({ enabled: false, aggregates: { categories: { EMAIL: 0 } } });
  });

  it('drops failed records and reports settings errors without leaking storage errors', async () => {
    const storage = memoryStorage();
    const controller = createAuditController(storage);
    const failure = new Error('synthetic-only');

    storage.write.mockRejectedValueOnce(failure);
    await expect(controller.setEnabled(true)).resolves.toBeUndefined();
    expect(await controller.readSettings()).toMatchObject({ enabled: false });
    await controller.setEnabled(true);

    storage.read.mockRejectedValueOnce(failure);
    await expect(controller.record(event)).resolves.toBeUndefined();
    storage.write.mockRejectedValueOnce(failure);
    await expect(controller.record(event)).resolves.toBeUndefined();
    await controller.record(event);

    storage.write.mockRejectedValueOnce(failure);
    await expect(controller.clear()).resolves.toBeUndefined();
    storage.read.mockRejectedValueOnce(failure);
    await expect(controller.readSettings()).resolves.toBeUndefined();
    expect(await controller.readSettings()).toMatchObject({ aggregates: { categories: { EMAIL: 1 } } });
  });

  it('skips corrupted stored data and can recover through explicit settings actions', async () => {
    const valid = await createAuditController(memoryStorage()).setEnabled(true);
    const storage = memoryStorage({ ...valid, text: 'synthetic-only' });
    const controller = createAuditController(storage);

    await expect(controller.readSettings()).resolves.toBeUndefined();
    await controller.record(event);
    expect(storage.write).not.toHaveBeenCalled();

    expect(await controller.clear()).toMatchObject({ enabled: false });
    expect(await storage.read()).toEqual(await controller.readSettings());
    await controller.setEnabled(true);
    await controller.record(event);
    expect(await controller.readSettings()).toMatchObject({ enabled: true, aggregates: { categories: { EMAIL: 1 } } });
  });
});

describe('audit sink', () => {
  beforeEach(() => vi.clearAllMocks());

  it('forwards only validated DTOs and absorbs transport errors', async () => {
    const send = vi.fn(async () => {
      throw new Error('synthetic-only');
    });
    const sink = createAuditSink(send);

    const invalidEvent = { ...event, text: 'synthetic-only' };
    await sink.record(invalidEvent);
    expect(send).not.toHaveBeenCalled();

    await expect(sink.record(event)).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledExactlyOnceWith(event);
    expect(browser.storage.local.get).not.toHaveBeenCalled();
  });

  it('shares the background writer with settings through browser storage.local', async () => {
    const items: Record<string, unknown> = {};
    vi.mocked(browser.storage.local.get).mockImplementation(async () => structuredClone(items));
    vi.mocked(browser.storage.local.set).mockImplementation(async (updates) => {
      Object.assign(items, structuredClone(updates));
    });

    const controller = getLocalAuditController();
    expect(getLocalAuditController()).toBe(controller);
    await Promise.all([controller.setEnabled(true), createAuditSink().record(event)]);

    expect(browser.storage.local.get).toHaveBeenLastCalledWith('lovconf.audit');
    expect(browser.storage.local.set).toHaveBeenLastCalledWith({ 'lovconf.audit': await controller.readSettings() });
    expect(await controller.readSettings()).toMatchObject({ enabled: true, aggregates: { categories: { EMAIL: 1 } } });
  });
});
