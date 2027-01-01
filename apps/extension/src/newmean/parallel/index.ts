import { browser, type Browser } from 'wxt/browser';
import { hasFields } from '../../gate/protocol';
import { infer } from '../automatic/infer';
import { tags } from '../engine/assets';
import { capacity, portName, validWindow } from './protocol';

type Port = Browser.runtime.Port;
interface Job {
  ids?: number[];
  length: number;
  resolve: (value: number[]) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}
const jobs = new Map<number, Job>();
let next = 0;
let channel: Port | undefined;
let opening: symbol | undefined;

function stop() {
  const port = channel;
  channel = undefined;
  opening = undefined;
  for (const job of jobs.values()) {
    clearTimeout(job.timeout);
    job.reject(new Error());
  }
  jobs.clear();
  port?.disconnect();
}

function dispatch(port: Port) {
  try {
    for (const [id, job] of jobs) {
      if (!job.ids) continue;
      port.postMessage({ id, ids: job.ids });
      delete job.ids;
    }
  } catch {
    stop();
  }
}

export function acceptParallelPort(port: Port): boolean {
  if (port.name !== portName) return false;
  const sender = port.sender;
  const origin = 'chrome-extension://' + browser.runtime.id;
  if (!opening || channel || !sender || sender.id !== browser.runtime.id || sender.tab !== undefined ||
      sender.origin !== origin || sender.url !== origin + '/offscreen.html') {
    port.disconnect();
    return true;
  }
  channel = port;
  opening = undefined;
  port.onDisconnect.addListener(() => {
    if (channel === port) stop();
  });
  port.onMessage.addListener((reply: unknown) => {
    if (channel !== port) return;
    if (!hasFields(reply, 'id', 'result') || typeof reply.id !== 'number') return stop();
    const job = jobs.get(reply.id);
    const result = reply.result;
    if (!job || job.ids || !Array.isArray(result) || result.length !== job.length ||
        !Array.from(result).every(tag => Number.isInteger(tag) && tag >= 0 && tag < tags.length)) return stop();
    jobs.delete(reply.id);
    clearTimeout(job.timeout);
    job.resolve(result);
  });
  dispatch(port);
  return true;
}

async function open() {
  const attempt = opening = Symbol();
  try {
    // A previous service worker may have left an orphaned document.
    if (await browser.offscreen.hasDocument() && attempt === opening) await browser.offscreen.closeDocument();
    if (attempt !== opening) return;
    await browser.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [browser.offscreen.Reason.WORKERS],
      justification: 'Параллельная локальная проверка текста в выделенных рабочих потоках',
    });
  } catch {
    if (opening === attempt) stop();
  }
}

export async function inferParallel(ids: unknown): Promise<number[]> {
  if (!validWindow(ids) || jobs.size >= capacity) throw new Error();
  if (!browser.offscreen?.createDocument || !browser.offscreen.hasDocument) return infer(ids);
  return new Promise((resolve, reject) => {
    jobs.set(++next, { ids, length: ids.length - 2, resolve, reject, timeout: setTimeout(stop, 20_000) });
    if (channel) dispatch(channel);
    else if (!opening) void open();
  });
}
