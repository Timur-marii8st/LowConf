import { DEFAULT_POLICY } from '@lovconf/policy';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Browser } from 'wxt/browser';
import { startBackground } from './background';
import { policyPort } from './protocol';

const extensionId = vi.hoisted(() => 'abcdefghijklmnopqrstuvwxyzabcdef');
const extensionOrigin = `chrome-extension://${extensionId}`;
const policyKey = 'lovconf.policy';
const settingsSender = { id: extensionId, url: `${extensionOrigin}/options.html`, origin: extensionOrigin };
const contentSender = {
  id: extensionId,
  url: 'https://chatgpt.com/c/synthetic',
  origin: 'https://chatgpt.com',
  frameId: 0,
  tab: {
    id: 1, index: 0, windowId: 1, groupId: -1, lastAccessed: 0, active: true,
    highlighted: false, pinned: false, selected: true, incognito: false,
    discarded: false, autoDiscardable: true, frozen: false,
  },
} satisfies Browser.runtime.MessageSender;

const mock = vi.hoisted(() => ({
  onMessage: { addListener: vi.fn() },
  onConnect: { addListener: vi.fn() },
  onInstalled: { addListener: vi.fn() },
  onChanged: { addListener: vi.fn() },
  setAccessLevel: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  audit: { record: vi.fn(), readSettings: vi.fn(), clear: vi.fn(), setEnabled: vi.fn() },
}));

vi.mock('wxt/browser', () => ({
  browser: {
    runtime: {
      id: extensionId, getURL: (path: string) => new URL(path, extensionOrigin).href,
      onMessage: mock.onMessage, onConnect: mock.onConnect, onInstalled: mock.onInstalled,
    },
    storage: {
      onChanged: mock.onChanged,
      local: { get: mock.get, set: mock.set, setAccessLevel: mock.setAccessLevel },
    },
  },
}));
vi.mock('../audit', () => ({ getLocalAuditController: () => mock.audit }));

beforeEach(() => {
  vi.resetAllMocks();
  mock.get.mockResolvedValue({});
  mock.set.mockResolvedValue(undefined);
  mock.setAccessLevel.mockResolvedValue(undefined);
  mock.audit.record.mockResolvedValue(undefined);
  const empty = { enabled: false, aggregates: { outcomes: { chatgpt: {}, claude: {} }, categories: {} } };
  mock.audit.readSettings.mockResolvedValue(empty);
  mock.audit.clear.mockResolvedValue(empty);
  mock.audit.setEnabled.mockResolvedValue({ ...empty, enabled: true });
});

function request(input: unknown, sender: Browser.runtime.MessageSender = settingsSender) {
  const handler = mock.onMessage.addListener.mock.calls[0]?.[0];
  return new Promise<unknown>((resolve) => {
    if (handler(input, sender, resolve) !== true) resolve(undefined);
  });
}

function connect(sender: Browser.runtime.MessageSender = contentSender) {
  const port = {
    name: policyPort, sender,
    postMessage: vi.fn(), disconnect: vi.fn(),
    onDisconnect: { addListener: vi.fn() }, onMessage: { addListener: vi.fn() },
  };
  mock.onConnect.addListener.mock.calls[0]?.[0](port);
  return {
    ...port,
    ack(revision: unknown) { port.onMessage.addListener.mock.calls[0]?.[0]({ type: 'SUSPENDED', revision }); },
  };
}

describe('trusted MV3 policy and audit broker', () => {
  it('initializes an absent policy on first installation and restricts local storage access', async () => {
    startBackground();
    mock.onInstalled.addListener.mock.calls[0]?.[0]({ reason: 'install' });
    expect(await request({ type: 'READ_SETTINGS' })).toMatchObject({ policy: DEFAULT_POLICY, audit: { enabled: false } });
    expect(mock.setAccessLevel).toHaveBeenCalledExactlyOnceWith({ accessLevel: 'TRUSTED_CONTEXTS' });
    expect(mock.set).toHaveBeenCalledExactlyOnceWith({ [policyKey]: DEFAULT_POLICY });
  });

  it('never restores defaults for malformed, unavailable, or subsequently missing policy', async () => {
    mock.get.mockResolvedValueOnce({ [policyKey]: { ...DEFAULT_POLICY, rules: { EMAIL: 'ALLOW' } } })
      .mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('synthetic error'));
    startBackground();
    expect(await request({ type: 'READ_SETTINGS' })).toMatchObject({ policy: null });
    for (let change = 0; change < 2; change += 1) {
      mock.onChanged.addListener.mock.calls[0]?.[0]({ [policyKey]: {} }, 'local');
      expect(await request({ type: 'READ_SETTINGS' })).toMatchObject({ policy: null });
    }
    expect(mock.set).not.toHaveBeenCalled();
  });

  it('preserves malformed stored policy even during first installation', async () => {
    mock.get.mockResolvedValue({ [policyKey]: null });
    startBackground();
    mock.onInstalled.addListener.mock.calls[0]?.[0]({ reason: 'install' });
    expect(await request({ type: 'READ_SETTINGS' })).toMatchObject({ policy: null });
    expect(mock.set).not.toHaveBeenCalled();
  });

  it('accepts settings changes only from its own settings page and validates the whole rules map', async () => {
    mock.get.mockResolvedValue({ [policyKey]: DEFAULT_POLICY });
    startBackground();
    const save = { type: 'SAVE_POLICY', rules: DEFAULT_POLICY.rules };
    expect(await request(save, contentSender)).toBeUndefined();
    expect(await request(save, { ...settingsSender, id: 'foreign-extension' })).toBeUndefined();
    expect(await request({ ...save, revision: 'forged' })).toBeUndefined();
    expect(await request({ ...save, rules: { EMAIL: 'ALLOW' } })).toBeNull();
    expect(mock.set).not.toHaveBeenCalled();
  });

  it('revokes approvals across connected composers before accepting each policy revision', async () => {
    mock.get.mockResolvedValue({ [policyKey]: DEFAULT_POLICY });
    startBackground();
    await request({ type: 'READ_SETTINGS' });
    const first = connect();
    const second = connect({ ...contentSender, url: 'https://claude.ai/new', origin: 'https://claude.ai' });
    const save = { type: 'SAVE_POLICY', rules: DEFAULT_POLICY.rules };
    const response = request(save);
    await vi.waitFor(() => expect(first.postMessage).toHaveBeenLastCalledWith({ type: 'SUSPEND', revision: expect.any(String) }));
    const revision = first.postMessage.mock.lastCall?.[0].revision;
    const newcomer = connect();
    expect(newcomer.postMessage).toHaveBeenLastCalledWith({ type: 'POLICY', policy: null });
    first.ack(revision);
    second.ack('obsolete');
    expect(mock.set).not.toHaveBeenCalled();
    second.ack(revision);
    expect(await response).toMatchObject({ policy: { ...DEFAULT_POLICY, revision } });
    expect(newcomer.postMessage).toHaveBeenLastCalledWith({ type: 'POLICY', policy: { ...DEFAULT_POLICY, revision } });

    const secondResponse = request(save);
    await vi.waitFor(() => expect(first.postMessage.mock.lastCall?.[0]).toMatchObject({ type: 'SUSPEND' }));
    const next = first.postMessage.mock.lastCall?.[0].revision;
    expect(next).not.toBe(revision);
    for (const port of [first, second, newcomer]) port.ack(next);
    expect(await secondResponse).toMatchObject({ policy: { ...DEFAULT_POLICY, revision: next } });
  });

  it('keeps the previous policy if a connected composer cannot acknowledge revocation', async () => {
    vi.useFakeTimers();
    try {
      mock.get.mockResolvedValue({ [policyKey]: DEFAULT_POLICY });
      startBackground();
      await request({ type: 'READ_SETTINGS' });
      const port = connect();
      const response = request({ type: 'SAVE_POLICY', rules: DEFAULT_POLICY.rules });
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await response).toBeNull();
      expect(mock.set).not.toHaveBeenCalled();
      expect(port.postMessage).toHaveBeenLastCalledWith({ type: 'POLICY', policy: DEFAULT_POLICY });
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects policy writes and retries when revocation delivery throws on a connected port', async () => {
    mock.get.mockResolvedValue({ [policyKey]: DEFAULT_POLICY });
    startBackground();
    await request({ type: 'READ_SETTINGS' });
    const port = connect();
    port.postMessage.mockImplementation((message: { type: string }) => {
      if (message.type === 'SUSPEND') throw new Error('Synthetic delivery failure');
    });
    const save = { type: 'SAVE_POLICY', rules: { ...DEFAULT_POLICY.rules, EMAIL: 'WARN' } };

    expect(await request(save)).toBeNull();
    expect(await request(save)).toBeNull();
    expect(port.postMessage.mock.calls.filter(([message]) => message.type === 'SUSPEND')).toHaveLength(2);
    expect(await request({ type: 'READ_SETTINGS' })).toMatchObject({ policy: DEFAULT_POLICY });
    expect(mock.set).not.toHaveBeenCalled();

    port.onDisconnect.addListener.mock.calls[0]?.[0]();
    expect(await request(save)).toMatchObject({ policy: { rules: save.rules } });
    expect(mock.set).toHaveBeenCalledTimes(1);
  });

  it('authenticates audit sources and settings requests independently', async () => {
    startBackground();
    const event = { provider: 'chatgpt', outcome: 'BLOCKED', categories: ['EMAIL'] };
    const message = { type: 'AUDIT', event };
    expect(await request(message, { ...contentSender, frameId: 2 })).toBeUndefined();
    expect(await request(message, { ...contentSender, origin: 'https://unrelated.example.test' })).toBeUndefined();
    expect(await request({ ...message, event: { ...event, provider: 'claude' } }, contentSender)).toBeUndefined();
    expect(await request({ ...message, event: { ...event, text: 'synthetic canary' } }, contentSender)).toBeUndefined();
    expect(await request({ type: 'SET_AUDIT', enabled: true }, contentSender)).toBeUndefined();
    expect(await request(message, contentSender)).toBe(true);
    expect(mock.audit.record).toHaveBeenCalledExactlyOnceWith(event);
    expect(await request({ type: 'SET_AUDIT', enabled: true })).toMatchObject({ audit: { enabled: true } });
    expect(mock.audit.setEnabled).toHaveBeenCalledExactlyOnceWith(true);
    expect(await request({ type: 'CLEAR_AUDIT' })).toMatchObject({ audit: { enabled: false } });
    expect(mock.audit.clear).toHaveBeenCalledTimes(1);
    const rejected = connect({ ...contentSender, origin: 'null' });
    expect(rejected.disconnect).toHaveBeenCalledTimes(1);
    expect(rejected.postMessage).not.toHaveBeenCalled();
  });
});

it.each(['NER_WINDOW', 'NER_PARALLEL', 'SEMANTIC_WINDOW'])('accepts %s only from a supported top frame at the current revision', async type => {
  mock.get.mockResolvedValue({ [policyKey]: DEFAULT_POLICY });
  let resolve!: (tags: number[]) => void;
  const reply = new Promise<number[]>((done) => { resolve = done; });
  const infer = vi.fn(() => reply);
  startBackground(infer, { acceptParallelPort: () => false, inferParallel: infer }, async () => { await infer(); return 'keep'; });
  await request({ type: 'READ_SETTINGS' });
  const input = { type, ids: [0, 5, 2], revision: DEFAULT_POLICY.revision };
  for (const sender of [
    settingsSender, { ...contentSender, frameId: 1 }, { ...contentSender, id: 'foreign' },
    { ...contentSender, origin: 'https://other.invalid' },
    { ...contentSender, url: 'https://other.invalid/', origin: 'https://other.invalid' },
  ]) expect(await request(input, sender)).toBeUndefined();
  expect(await request({ ...input, revision: 'old' }, contentSender)).toBeUndefined();
  expect(await request({ ...input, extra: true }, contentSender)).toBeUndefined();
  expect(infer).not.toHaveBeenCalled();
  const result = request(input, contentSender);
  expect(infer).toHaveBeenCalledOnce();
  mock.get.mockResolvedValue({});
  mock.onChanged.addListener.mock.calls[0]?.[0]({ [policyKey]: {} }, 'local');
  await request({ type: 'READ_SETTINGS' });
  resolve([0]);
  expect(await result).toBeNull();
});

it('limits new origins to experimental inference and rejects frame, origin and audit mismatches', async () => {
  mock.get.mockResolvedValue({ [policyKey]: DEFAULT_POLICY });
  const infer = vi.fn(async () => [0]);
  const parallel = { acceptParallelPort: () => false, inferParallel: infer };
  startBackground(infer, parallel);
  await request({ type: 'READ_SETTINGS' });
  const input = { type: 'NER_PARALLEL', ids: [0, 5, 2], revision: DEFAULT_POLICY.revision };
  for (const origin of ['https://grok.com', 'https://chat.qwen.ai', 'https://chat.deepseek.com']) {
    const sender = { ...contentSender, origin, url: origin + '/' };
    expect(connect(sender).disconnect).not.toHaveBeenCalled();
    expect(await request(input, sender)).toEqual([0]);
    expect(await request(input, { ...sender, frameId: 2 })).toBeUndefined();
    expect(await request(input, { ...sender, url: 'blob:' + origin + '/id' })).toBeUndefined();
    expect(await request(input, { ...sender, url: origin + '.invalid/', origin: origin + '.invalid' })).toBeUndefined();
    expect(await request({ ...input, revision: 'old' }, sender)).toBeUndefined();
    const event = { provider: 'chatgpt', outcome: 'BLOCKED', categories: ['PASSWORD'] };
    expect(await request({ type: 'AUDIT', event }, sender)).toBeUndefined();
  }
  expect(infer).toHaveBeenCalledTimes(3);
  expect(mock.audit.record).not.toHaveBeenCalled();
});

it('does not trust additional sites in the standard build', () => {
  startBackground();
  for (const origin of ['https://grok.com', 'https://chat.qwen.ai', 'https://chat.deepseek.com']) {
    expect(connect({ ...contentSender, origin, url: origin + '/' }).disconnect).toHaveBeenCalledOnce();
  }
});
