import { expect, it, vi } from 'vitest';

const port = vi.hoisted(() => ({
  onMessage: { addListener: vi.fn() },
  onDisconnect: { addListener: vi.fn() },
  postMessage: vi.fn(),
  disconnect: vi.fn(),
}));
vi.mock('wxt/browser', () => ({ browser: { runtime: { connect: () => port } } }));

it('uses at most three workers, terminates on idle, and drops queued work on disconnect', async () => {
  const workers: LocalWorker[] = [];
  class LocalWorker {
    constructor() { workers.push(this); }
    terminate = vi.fn();
    postMessage = vi.fn();
    onmessage!: (event: { data: number[] }) => void;
  }
  vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  vi.stubGlobal('Worker', LocalWorker);
  vi.useFakeTimers();
  try {
    await import('../../../entrypoints/offscreen/main');
    const send = port.onMessage.addListener.mock.calls[0]![0];
    const disconnect = port.onDisconnect.addListener.mock.calls[0]![0];
    for (let id = 1; id <= 4; id++) send({ id, ids: [0, id, 2] });
    expect(workers).toHaveLength(3);
    const reply = (index: number) => workers[index]!.onmessage({ data: [0] });
    reply(2);
    expect(workers[2]!.postMessage).toHaveBeenCalledTimes(2);
    reply(0);
    reply(1);
    reply(2);
    expect(port.postMessage.mock.calls.map(([message]) => message.id)).toEqual([3, 1, 2, 4]);
    vi.advanceTimersByTime(20_000);
    for (const worker of workers) expect(worker.terminate).toHaveBeenCalledOnce();
    send({ id: 5, ids: [0, 5, 2] });
    expect(workers).toHaveLength(4);
    disconnect();
    expect(workers[3]!.terminate).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
