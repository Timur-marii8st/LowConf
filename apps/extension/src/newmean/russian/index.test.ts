import { describe, expect, it } from 'vitest';
import { prepare } from './index';

describe('Russian local feature extraction', () => {
  it('canonicalizes grammatical forms while retaining a synthetic name and digits', () => {
    const { normalized, flags } = prepare('Согласовали с «СинтМаяк» скидку по двум контрактам в 12,5%.');
    expect(normalized.includes('согласовать с «СинтМаяк» скидка по двум контракт в 12,5 %')).toBe(true);
    expect([...flags].sort()).toEqual(['action', 'amount', 'specific', 'terms']);
  });

  it('handles written, compact and inflected money without rounding', () => {
    for (const [source, expected] of [
      ['Двести пятьдесят тысяч рублей', '250 тыс руб'],
      ['полтора ляма баксов', '1.5 млн USD'],
      ['1,25кк', '1,25 млн'],
      ['120\u00a0000₽', '120 000 руб'],
      ['пяти процентов', '5 %'],
      ['€125', 'EUR 125'],
    ] as const) {
      const result = prepare(source);
      expect(result.normalized === expected).toBe(true);
      expect(result.flags.has('amount')).toBe(true);
    }
  });

  it('keeps identifiers and nonfinancial lookalikes intact', () => {
    const source = 'X-42 к утру, лимон, зеленых, мульт, 17кг и скидка_1';
    const result = prepare(source);
    expect(result.normalized === source).toBe(true);
    expect([...result.flags]).toEqual(['specific']);
  });

  it('maps jargon, corrects known swaps and excludes unrelated tokens', () => {
    const result = prepare('Апрувнули скдику и себес в 400к');
    expect(result.normalized === 'согласовать скидка и себестоимость в 400 тыс').toBe(true);
    expect([...result.flags].sort()).toEqual(['action', 'amount', 'financial', 'slang', 'specific', 'terms', 'typo']);
    expect(prepare('Кошка на складе').flags.has('typo')).toBe(false);
  });

  it('distinguishes explicit nondisclosure from publication', () => {
    for (const source of ['не публичная цена', 'ещё не были опубликованы', 'не в открытом доступе', 'непубличный тариф', 'не для всех']) {
      const { flags } = prepare(source);
      expect(flags.has('secrecy') && !flags.has('public')).toBe(true);
    }
    const { flags } = prepare('Опубликованные на сайте тарифы');
    expect(flags.has('public') && !flags.has('secrecy')).toBe(true);
  });

  it('marks contexts independently and does not treat a question or hypothetical as a fact', () => {
    const operations = prepare('Между нами, закрываем филиалы').flags;
    expect([...operations].sort()).toEqual(['action', 'operations', 'secrecy']);
    const method = prepare('Учебный пример рецептуры, добавляем смесь').flags;
    expect([...method].sort()).toEqual(['hypothetical', 'knowhow']);
    expect([...prepare('Назначили созвон?').flags]).toEqual(['routine']);
  });

  it('keeps negative decisions and ordinary unit counts distinct', () => {
    expect(prepare('Договор не подписан').flags.has('action')).toBe(false);
    expect(prepare('Партия 230 штук').flags.has('amount')).toBe(false);
    expect(prepare('Цена 20 штук').flags.has('amount')).toBe(true);
  });

  it('returns fresh state for empty, malformed and maximum-length fragments', () => {
    prepare('').flags.add('secrecy');
    expect(prepare('   ').flags.size).toBe(0);
    const source = '\ud800' + 'я'.repeat(511);
    expect(prepare(source).normalized === source).toBe(true);
  });
});
