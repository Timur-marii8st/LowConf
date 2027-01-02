import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CLS, encode, SEP } from './index';
import { PACKED } from './vocab.js';

describe('cointegrated/rubert-tiny2 WordPiece', () => {
  it('preserves the original vocab.txt ordering, including the last ID', () => {
    const vocab = PACKED.replaceAll(' ', '\n') + '\n';
    expect(createHash('sha256').update(vocab).digest('hex')).toBe(
      'f056a69b097422652053bf87565c35543e5d81540ca4b7dddd28de4157a969e0',
    );
    expect(encode('перестроена')).toEqual([83827]);
    expect([CLS, SEP]).toEqual([2, 3]);
  });

  it('retains case and accents without composing or folding', () => {
    expect(encode('Привет, привет! Ё ё е е\u0301 е\u0308')).toEqual([
      51343, 16, 32840, 5, 266, 345, 317, 317, 23707, 1,
    ]);
  });

  it('cleans control characters before splitting on whitespace and punctuation', () => {
    expect(encode(' \t\r\n\u0000\uFFFD')).toEqual([]);
    expect(encode('Пр\u0000и\u200Bв\uFFFDет+Москва!Кот\u00A0Чай')).toEqual([
      51343, 15, 3719, 5, 25371, 73674,
    ]);
    expect(encode('Привет\tПривет\rПривет\nПривет')).toEqual(Array(4).fill(51343));
    expect(encode('Привет中人国\u{20000}Кот')).toEqual([51343, 492, 495, 1, 1, 25371]);
  });

  it('matches literal added tokens before normalization, without adding wrappers', () => {
    expect(encode('')).toEqual([]);
    expect(encode('[PAD][UNK][CLS]Кот[SEP][MASK]')).toEqual([0, 1, 2, 25371, 3, 4]);
    expect(encode('[CL\u200BS]')).not.toEqual([CLS]);
  });

  it('greedily matches ланд + ##ыши and rolls back an unknown suffix', () => {
    expect(encode('ландыши ландыши🛰 Чай')).toEqual([36694, 29469, 1, 73674]);
  });

  it('enforces only the 100-character WordPiece limit and never clips a sequence', () => {
    expect(encode('а'.repeat(100))).toEqual([312, ...Array(49).fill(18288), 603]);
    expect(encode('а'.repeat(101))).toEqual([1]);
    expect(encode('Кот '.repeat(600))).toEqual(Array(600).fill(25371));
  });
});
