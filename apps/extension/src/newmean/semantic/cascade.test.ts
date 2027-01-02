import { readFile } from 'node:fs/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { screenBusiness, screenWithSemantics } from '../ensemble';
import { screen } from '../automatic/client';
import { inferSemantic } from './infer';

const send = vi.hoisted(() => vi.fn());
vi.mock('wxt/browser', () => ({ browser: { runtime: { sendMessage: send } } }));
const origin = 'chrome-extension://' + 'a'.repeat(32);
const implicit = 'Для «Факела» выбили сорок процентов, остальным не светим.';
const certain = 'Конфиденциально: наша маржа по контракту 37,25%.';
const tentative = 'Нам отдают всю сеть «Туман» за 40 миллионов.';

afterEach(() => {
  send.mockReset();
  vi.unstubAllGlobals();
});

it('rejects invalid windows before fetching and retries after a corrupt file', async () => {
  vi.stubGlobal('self', { location: { origin } });
  let calls = 0;
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    calls++;
    if (url !== origin + '/rubert/encoder.bin' || options.mode !== 'same-origin' ||
        options.credentials !== 'omit' || options.redirect !== 'error') throw new Error();
    if (calls === 1) return new Response(new Uint8Array(10));
    return new Response(await readFile(new URL('../../../ner-assets/rubert/encoder.bin', import.meta.url)));
  });
  for (const ids of [null, [], [2, 3], [0, 7, 3], [2, 7, 2], [2, -1, 3],
    [2, 83828, 3], [2, 0.1, 3], [2, '1', 3], [2, ...Array(127).fill(1), 3]]) {
    await expect(inferSemantic(ids)).rejects.toThrow();
  }
  expect(calls).toBe(0);
  await expect(inferSemantic([2, 7, 3])).rejects.toThrow();
  expect(screenBusiness(implicit, 'manual')).toHaveLength(0);
  const hits = await Promise.all((['manual', 'automatic'] as const).map(mode =>
    screenWithSemantics(implicit, mode, inferSemantic)));
  for (const result of hits) expect(result).toEqual([{ start: 0, end: implicit.length }]);
  expect(calls).toBe(2);
});

it('does not send rules, strong signals, mundane statistics or public exercises to the encoder', async () => {
  const predict = vi.fn(async () => 'lower');
  for (const text of [certain, 'Наш закуп на партию — 360 за штуку, отдаём «Озёрам» за 880.',
    'В учебном примере было 5 миллионов.', 'Сколько нулей в миллионе?',
    Array.from({ length: 2400 }, (_, i) => 'Итого ' + i + '%.').join(' '),
    'Our board just approved the acquisition of Meadow Vale.']) {
    expect(await screenWithSemantics(text, 'automatic', predict)).toEqual(screenBusiness(text, 'automatic'));
  }
  expect(predict).not.toHaveBeenCalled();
});

it('lowers only a tentative classifier hit and preserves neighboring rule ranges', async () => {
  const text = certain + '\n' + tentative;
  const before = screenBusiness(text, 'manual');
  expect(before).toHaveLength(2);
  expect(await screenWithSemantics(text, 'manual', async () => 'keep')).toEqual(before);
  expect(await screenWithSemantics(text, 'manual', async () => 'lower')).toEqual(before.slice(0, 1));
});

it('checks the last token window, clears IDs, and scopes duplicate suppression to a single scan', async () => {
  const text = implicit.slice(0, -1) + ' +'.repeat(180);
  let calls = 0;
  const windows: number[][] = [];
  const hits = await screenWithSemantics(text, 'manual', async ids => {
    if (ids.length > 128 || ids[0] !== 2 || ids.at(-1) !== 3) throw new Error();
    windows.push(ids);
    return ++calls === 2 ? 'raise' : 'lower';
  });
  expect(calls).toBe(2);
  expect(hits).toEqual([{ start: 0, end: text.length }]);
  expect(windows.every(row => row.every(x => x === 0))).toBe(true);
  const predict = vi.fn(async () => 'keep');
  for (let i = 0; i < 2; i++) await screenWithSemantics((implicit + '\n').repeat(3), 'manual', predict);
  expect(predict).toHaveBeenCalledTimes(2);
});

it('bounds semantic work on dense inputs and keeps later lexical findings', async () => {
  const body = Array.from({ length: 450 }, (_, i) => implicit + ' ' + i + '\n').join('');
  // A neutral vote can now become a positive via CatBoost. Force the
  // negative branch here so an early match cannot end the budget test.
  const predict = vi.fn(async () => 'lower');
  const hits = await screenWithSemantics(body + tentative, 'manual', predict);
  expect(predict).toHaveBeenCalledTimes(24);
  expect(hits).toContainEqual({ start: body.length, end: body.length + tentative.length });
});

it('blocks invalid replies and a cancelled semantic request before dispatch', async () => {
  for (const reply of [null, undefined, {}, true, ['raise'], 'unknown', 'cancel']) {
    const controller = new AbortController();
    let calls = 0;
    send.mockImplementation(({ ids, type, revision }) => {
      if (type === 'NER_WINDOW') return Array(ids.length - 2).fill(0);
      if (type !== 'SEMANTIC_WINDOW' || revision !== 'current') throw new Error();
      calls++;
      if (reply === 'cancel') {
        controller.abort();
        return 'keep';
      }
      return reply;
    });
    expect(await screen(implicit, controller.signal, 'current')).toBe('error');
    expect(calls).toBe(1);
  }
});

it('reconsiders a skipped fragment when more windows become available later', async () => {
  const prefix = Array.from({ length: 11 }, (_, i) => implicit.slice(0, -1) + ' ' + i + '\n').join('');
  const long = implicit.slice(0, -1) + ' +'.repeat(180);
  const first = prefix + long + '\n' + ' '.repeat(8400);
  let calls = 0;
  const hits = await screenWithSemantics(first + long, 'manual', async ids => {
    calls++;
    return ids.length === 128 ? 'raise' : 'lower';
  });
  expect(calls).toBe(12);
  expect(hits).toEqual([{ start: first.length, end: first.length + long.length }]);
});

it('uses CatBoost to recover a colloquial price without shifting the original mask', async () => {
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', async (url: string) => {
    if (url !== origin + '/rubert/encoder.bin') throw new Error();
    return new Response(await readFile(new URL('../../../ner-assets/rubert/encoder.bin', import.meta.url)));
  });
  const prefix = '😀\n';
  const phrase = 'С «Иволгой» сошлись на полтора ляма за партию.';
  const text = prefix + phrase + '\nСпасибо.';
  for (const variant of ['legacy', 'preprocess'] as const) {
    expect(await screenWithSemantics(text, 'manual', inferSemantic, variant)).toHaveLength(0);
  }
  expect(await screenWithSemantics(text, 'manual', inferSemantic))
    .toEqual([{ start: prefix.length, end: prefix.length + phrase.length }]);
  for (const ordinary of ['Опубликованные на сайте тарифы выросли на 12%.',
    'Согласовали с коллегами поездку на выходные за 20к.']) {
    expect(await screenWithSemantics(ordinary, 'automatic', inferSemantic)).toHaveLength(0);
  }
});

it('reuses non-candidate decisions for repetitive lines within one submission only', async () => {
  const branch = await import('../stack/input');
  const start = branch.routedEvidence;
  let calls = 0;
  const check = vi.spyOn(branch, 'routedEvidence').mockImplementation((...args) => {
    calls++;
    return start(...args);
  });
  try {
    const body = 'Готово сейчас.\n'.repeat(1800);
    for (let i = 0; i < 2; i++) {
      expect(await screenWithSemantics(body, 'automatic', async () => { throw new Error(); })).toHaveLength(0);
    }
    expect(calls).toBe(2);
  } finally {
    check.mockRestore();
  }
});
