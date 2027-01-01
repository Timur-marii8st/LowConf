import { browser } from 'wxt/browser';
import { hasFields } from '../../src/gate/protocol';
import { capacity, portName, validWindow } from '../../src/newmean/parallel/protocol';

const port = browser.runtime.connect({ name: portName });
const limit = navigator.hardwareConcurrency >= 8 ? 3 : navigator.hardwareConcurrency >= 4 ? 2 : 1;
const queue: { id: number; ids: number[] }[] = [];
const workers = new Map<Worker, number | undefined>();
let idle: ReturnType<typeof setTimeout> | undefined;

function terminate() {
  clearTimeout(idle);
  queue.length = 0;
  for (const worker of workers.keys()) worker.terminate();
  workers.clear();
}

function fail() {
  terminate();
  port.disconnect();
}

function create() {
  const worker = new Worker(new URL('../../src/newmean/parallel/infer.worker.ts', import.meta.url), { type: 'module' });
  worker.onerror = event => {
    event.preventDefault();
    fail();
  };
  worker.onmessageerror = fail;
  worker.onmessage = ({ data }: MessageEvent<unknown>) => {
    const id = workers.get(worker);
    if (id === undefined) return fail();
    workers.set(worker, undefined);
    try {
      port.postMessage({ id, result: data });
      schedule();
    } catch {
      fail();
    }
  };
  workers.set(worker, undefined);
  return worker;
}

function schedule() {
  clearTimeout(idle);
  while (queue.length) {
    let worker = Array.from(workers.keys()).find(item => workers.get(item) === undefined);
    if (!worker) {
      if (workers.size >= limit) return;
      worker = create();
    }
    const { id, ids } = queue.shift()!;
    workers.set(worker, id);
    worker.postMessage(ids);
  }
  if (Array.from(workers.values()).every(id => id === undefined)) idle = setTimeout(terminate, 20_000);
}

port.onDisconnect.addListener(terminate);
port.onMessage.addListener((request: unknown) => {
  if (!hasFields(request, 'id', 'ids') || typeof request.id !== 'number' ||
      !Number.isSafeInteger(request.id) || !validWindow(request.ids) || queue.length >= capacity) return fail();
  queue.push({ id: request.id, ids: request.ids });
  try {
    schedule();
  } catch {
    fail();
  }
});
