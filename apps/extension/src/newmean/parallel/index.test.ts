import { afterEach, expect, it, vi } from 'vitest';
import { browser, type Browser } from 'wxt/browser';
import { acceptParallelPort, inferParallel } from './index';
import { capacity, portName } from './protocol';

vi.mock('wxt/browser', () => ({
  browser: {
    runtime: { id: 'a'.repeat(32) },
    offscreen: {
      Reason: { WORKERS: 'WORKERS' },
      hasDocument: async () => false,
      createDocument: vi.fn(async () => {}),
      closeDocument: vi.fn(async () => {}),
    },
  },
}));
vi.mock('../automatic/infer', () => ({ infer: async () => [0] }));

function connect(sender = {}) {
  const origin = 'chrome-extension://' + browser.runtime.id;
  let receive!: (reply: unknown) => void;
  let disconnect!: () => void;
  const sent: number[] = [];
  const port = {
    sender: { origin, url: origin + '/offscreen.html', id: browser.runtime.id, ...sender },
    name: portName,
    disconnect: vi.fn(),
    onDisconnect: { addListener: (fn: typeof disconnect) => { disconnect = fn; } },
    onMessage: { addListener: (fn: typeof receive) => { receive = fn; } },
    postMessage: ({ id }: { id: number }) => sent.push(id),
  };
  expect(acceptParallelPort(port as unknown as Browser.runtime.Port)).toBe(true);
  return { receive, disconnect, sent, rejected: port.disconnect };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('limits delivery to the private document and matches out-of-order replies', async () => {
  const a = inferParallel([0, 7, 2]);
  const b = inferParallel([0, 9, 8, 2]);
  await Promise.resolve();
  expect(browser.offscreen.createDocument).toHaveBeenCalledTimes(1);
  for (const sender of [{ id: 'foreign' }, { tab: {} }, { origin: 'https://chatgpt.com' }, { url: 'bad' }]) {
    const fake = connect(sender);
    expect(fake.rejected).toHaveBeenCalledOnce();
    expect(fake.sent).toHaveLength(0);
  }
  const port = connect();
  expect(port.sent).toHaveLength(2);
  port.receive({ id: port.sent[1], result: [1, 2] });
  port.receive({ id: port.sent[0], result: [3] });
  expect(await a).toEqual([3]);
  expect(await b).toEqual([1, 2]);
  port.disconnect();
});

it('drops pending work on disconnect, malformed replies or timeout and reconnects', async () => {
  vi.useFakeTimers();
  const start = () => expect(inferParallel([0, 7, 2])).rejects.toThrow();
  const first = start();
  const stale = connect();
  stale.disconnect();
  await first;
  const next = start();
  const active = connect();
  stale.receive({ id: active.sent[0], result: [1] });
  active.receive({ id: active.sent[0], result: [27] });
  await next;
  const pending = Array.from({ length: capacity }, start);
  await start();
  vi.advanceTimersByTime(20_000);
  await Promise.all(pending);
});

it('rejects invalid input and creation errors, falls back only without API support', async () => {
  await expect(inferParallel([0, 35_298, 2])).rejects.toThrow();
  expect(browser.offscreen.createDocument).not.toHaveBeenCalled();
  vi.mocked(browser.offscreen.createDocument).mockRejectedValueOnce(new Error());
  await expect(inferParallel([0, 7, 2])).rejects.toThrow();
  const api = browser.offscreen;
  try {
    Reflect.set(browser, 'offscreen', undefined);
    expect(await inferParallel([0, 7, 2])).toEqual([0]);
  } finally {
    Reflect.set(browser, 'offscreen', api);
  }
});
