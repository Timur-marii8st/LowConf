import { passages } from './passages';
import { expect, it, vi } from 'vitest';
import { detectBusiness } from '../business';
import { isBoundary, MAX_HITS } from '../engine/assets';
import * as classifier from './features';
import { classify, screenBusiness } from './index';

const known = 'Конфиденциально: наша маржа по контракту 37,25%.';

it('does not score unrelated fragments or duplicate an existing automatic warning', () => {
  const predict = vi.spyOn(classifier, 'score');
  try {
    expect(screenBusiness('Верни результат в виде таблицы.\nОбъясни разницу между SQL и JSON.', 'automatic')).toHaveLength(0);
    expect(screenBusiness(known, 'automatic')).toEqual(detectBusiness(known));
    expect(screenBusiness(known, 'manual')).toEqual(detectBusiness(known));
    expect(predict).not.toHaveBeenCalled();
  } finally {
    predict.mockRestore();
  }
});

it('bounds passages and retains the end of long lines, decimals and UTF-16 boundaries', () => {
  const text = 'x'.repeat(511) + '😀'.repeat(16000) + ' abc 32.16';
  const ranges = Array.from(passages(text));
  expect(ranges.at(-1)?.end).toBe(text.length);
  let edge = 0;
  for (const { start, end } of ranges) {
    expect(start <= edge && end > edge && end - start <= 512).toBe(true);
    expect(isBoundary(text, start) && isBoundary(text, end)).toBe(true);
    edge = end;
  }
  expect(Array.from(passages('  Title:\r\nQ4 3.5%.\n  '))).toEqual([
    { start: 2, end: 8 }, { start: 10, end: 18 }, { start: 2, end: 18, paired: true },
  ]);
});

it('keeps the overflow sentinel and never treats invalid scores as clean', () => {
  expect(screenBusiness((known + '\n').repeat(257), 'automatic')).toHaveLength(MAX_HITS + 1);
  expect(screenBusiness((known + '\n').repeat(257), 'manual')).toHaveLength(MAX_HITS + 1);
  expect(() => classifier.score(classifier.describe(known), { bias: NaN, weights: {} })).toThrow();
  expect(classify('')).toBe(false);
});

const extra = 'Наш совет директоров одобрил продажу подразделения «Яхонт».';
it('finds implicit disclosures missed by the baseline in both languages', () => {
  for (const text of [extra, 'Our board just approved the acquisition of Meadow Vale.']) {
    expect(detectBusiness(text)).toHaveLength(0);
    expect(screenBusiness(text, 'automatic')).toHaveLength(1);
    expect(screenBusiness(text, 'manual')).toEqual([{ start: 0, end: text.length }]);
  }
  for (const text of ['Придумай пример закрытой сделки для учебного курса.', 'Explain the public price of 25 dollars.']) {
    expect(screenBusiness(text, 'automatic')).toHaveLength(0);
  }
});

it('does not drop a later model-only result when a rule matched another clause', () => {
  const prefix = '😀 ' + known.slice(0, -1) + '; ';
  const text = prefix + extra;
  expect(screenBusiness(text, 'automatic')).toEqual(detectBusiness(text));
  expect(screenBusiness(text, 'manual')).toContainEqual({ start: prefix.length, end: text.length });
});

it('inspects overlapping windows in manual mode and merges intersecting ranges', () => {
  const text = extra.slice(0, -1) + ' '.repeat(445) + extra;
  const results = screenBusiness(text, 'manual');
  expect(results).toEqual([{ start: 0, end: text.length }]);
});

it('checks a fact independently after a heading already caught by a rule', () => {
  const header = known.slice(0, -1) + ':\n';
  expect(screenBusiness(header + extra, 'manual')).toContainEqual({
    start: header.length, end: header.length + extra.length,
  });
});

it('does not leave the suffix of a name at a model window boundary', () => {
  const text = extra.slice(0, extra.indexOf('«')).padEnd(508, ' ') + '«Медная гора».';
  expect(screenBusiness(text, 'manual')).toEqual([{ start: 0, end: text.length }]);
});
