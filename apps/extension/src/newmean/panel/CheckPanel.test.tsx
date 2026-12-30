// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import { CheckPanel } from './CheckPanel';

const jobs: FakeWorker[] = [];
class FakeWorker {
  constructor() { jobs.push(this); }
  postMessage = vi.fn();
  terminate = vi.fn();
  onmessage!: (event: MessageEvent) => void;
  onerror!: (event: ErrorEvent) => void;
  onmessageerror!: () => void;

  reply(data: unknown) {
    act(() => this.onmessage(new MessageEvent('message', { data })));
  }
}

const hit = { start: 2, end: 5, category: 'PERSON', source: 'model' };
const found = { ok: true, hits: [hit] };

describe('manual check panel', () => {
  let host: HTMLElement;
  let root: Root;
  let field: HTMLTextAreaElement;
  let status: HTMLElement;
  let check: HTMLButtonElement;
  let clear: HTMLButtonElement;

  function button(name: string) {
    return Array.from(host.querySelectorAll('button')).find((item) => item.textContent === name);
  }

  function edit(text: string) {
    field.value = text;
    act(() => { field.dispatchEvent(new Event('input', { bubbles: true })); });
  }

  function scan() {
    act(() => check.click());
    return jobs.at(-1)!;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('Worker', FakeWorker);
    jobs.length = 0;
    host = document.createElement('main');
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<CheckPanel />));
    field = host.querySelector('textarea')!;
    status = host.querySelector('[role=status]')!;
    check = button('Проверить текст')!;
    clear = button('Очистить')!;
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('only checks on demand and never serializes the draft into markup or a form', () => {
    const draft = '🎵abc <img src="synthetic-example">';
    edit(draft);
    expect(jobs).toHaveLength(0);
    expect(field.getAttribute('spellcheck')).toBe('false');
    expect(field.autocomplete).toBe('off');
    expect([...new FormData(field.form!).keys()]).toHaveLength(0);
    expect(field.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))).toBe(false);
    const job = scan();
    expect(job.postMessage).toHaveBeenCalledWith(draft);
    expect(check.disabled).toBe(true);
    job.reply(found);
    expect(job.terminate).toHaveBeenCalledOnce();
    expect(field.value).toBe(draft);
    expect(host.innerHTML).not.toContain('synthetic-example');
    expect(status.dataset.state).toBe('found');
    act(() => clear.click());
    expect(field.value).toBe('');
    expect(button('Скрыть найденное')).toBeUndefined();
    expect(check.disabled).toBe(true);
  });

  it('counts exact matches once and merges overlapping ranges before explicit replacement', () => {
    edit('🎵abcdef x y');
    scan().reply({ ok: true, hits: [
      { ...hit, start: 9, end: 10 },
      { ...hit, start: 4, end: 8, category: 'EMAIL' },
      { ...hit, source: 'rule' },
      hit,
    ] });
    expect(status.querySelector('[data-category=PERSON] strong')?.textContent).toBe('2');
    expect(status.querySelector('[data-category=EMAIL] strong')?.textContent).toBe('1');
    expect(field.value).toBe('🎵abcdef x y');
    act(() => button('Скрыть найденное')!.click());
    expect(field.value).toBe('🎵[СКРЫТО] [СКРЫТО] y');
    expect(status.dataset.state).toBe('masked');
    expect(button('Скрыть найденное')).toBeUndefined();
    scan().reply({ ok: true, hits: [] });
    expect(status.dataset.state).toBe('empty');
  });

  it('keeps overlong input intact and refuses to scan a truncated prefix', () => {
    edit('a'.repeat(MAX_TEXT_LENGTH + 1));
    expect(field.value.length).toBe(MAX_TEXT_LENGTH + 1);
    expect(status.dataset.state).toBe('limit');
    expect(check.disabled).toBe(true);
    edit('a'.repeat(MAX_TEXT_LENGTH));
    expect(scan().postMessage).toHaveBeenCalledOnce();
  });

  it.each([
    { ok: false },
    null,
    { ok: true, hits: Array(257).fill(hit) },
    { ok: true, hits: [hit, { ...hit, start: 1 }] },
    { ok: true, hits: [{ ...hit, end: 6 }] },
    { ok: true, hits: [{ ...hit, start: -1 }] },
    { ok: true, hits: [{ ...hit, end: 2 }] },
    { ok: true, hits: [{ ...hit, category: 'constructor' }] },
    { ok: true, hits: [{ ...hit, category: 'synthetic-example' }] },
    { ok: true, hits: [null] },
  ].map((data) => ({ data })))('rejects failed or malformed replies (#$#)', ({ data }) => {
    edit('🎵abc');
    scan().reply(data);
    expect(status.dataset.state).toBe('error');
    expect(host.textContent).not.toContain('synthetic-example');
    expect(button('Скрыть найденное')).toBeUndefined();
    expect(field.value).toBe('🎵abc');
  });

  it('ignores stale callbacks even if identical text was retyped', () => {
    edit('🎵abc');
    const first = scan();
    edit('🎵def');
    expect(first.terminate).toHaveBeenCalledOnce();
    edit('🎵abc');
    const second = scan();
    first.reply(found);
    expect(status.dataset.state).toBe('busy');
    second.reply(found);
    edit('🎵def');
    expect(status.dataset.state).toBe('idle');
    expect(button('Скрыть найденное')).toBeUndefined();
  });

  it('verifies the live field even after changes without an input event', () => {
    edit('🎵abc');
    const first = scan();
    field.value = '🎵def';
    first.reply(found);
    expect(status.dataset.state).toBe('idle');
    scan().reply(found);
    field.value = '🎵ghi';
    act(() => button('Скрыть найденное')!.click());
    expect(field.value).toBe('🎵ghi');
    expect(status.dataset.state).toBe('idle');
  });

  it('terminates on timeout, displays a static failure and allows retry', () => {
    vi.useFakeTimers();
    edit('🎵abc');
    const job = scan();
    act(() => { vi.advanceTimersByTime(120_000); });
    expect(job.terminate).toHaveBeenCalledOnce();
    job.reply(found);
    expect(status.dataset.state).toBe('error');
    const next = scan();
    const event = new ErrorEvent('error', { message: 'synthetic-example', cancelable: true });
    act(() => next.onerror(event));
    expect(next.terminate).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
    expect(status.dataset.state).toBe('error');
    expect(host.textContent).not.toContain('synthetic-example');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('releases work and clears the draft on clear, pagehide and unmount', () => {
    edit('🎵abc');
    const first = scan();
    act(() => clear.click());
    expect(first.terminate).toHaveBeenCalledOnce();
    edit('🎵abc');
    const second = scan();
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(second.terminate).toHaveBeenCalledOnce();
    expect(field.value).toBe('');
    expect(status.dataset.state).toBe('idle');
    edit('🎵abc');
    const third = scan();
    act(() => root.render(null));
    expect(third.terminate).toHaveBeenCalledOnce();
    expect(field.value).toBe('');
  });
});
