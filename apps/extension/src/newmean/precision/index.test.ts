import { expect, it } from 'vitest';
import type { Category, Hit } from '../protocol';
import { shouldWarn } from './index';

function model(text: string, category: Category, value = text): Hit {
  const start = text.indexOf(value);
  if (start < 0) throw new Error('Invalid synthetic fixture');
  return { category, source: 'model', start, end: start + value.length };
}

it('leaves rules to policy and retains a significant model hit in either order', () => {
  const text = '😀 https://example.org Вера';
  const name = model(text, 'PERSON', 'Вера');
  const rule = { ...name, source: 'rule' } as const;
  const url = model(text, 'URL', 'https://example.org');
  expect(shouldWarn(text, [])).toBe(false);
  expect(shouldWarn(text, [rule, url])).toBe(false);
  expect(shouldWarn(text, [url, rule, name])).toBe(true);
  expect(shouldWarn(text, [name, rule, url])).toBe(true);
});

it('recognizes whole placeholders even when the model tags only a fragment', () => {
  for (const [text, value] of [
    ['[PHONE_1]', 'PHONE_1'], ['API_KEY=YOUR_API_KEY_HERE', 'YOUR_API_KEY_'],
    ['<YOUR_TOKEN>', 'YOUR_TOKEN'], ['Пароль: ${PASSWORD}', 'PASSWORD'],
    ['[PERSON_12]', 'PERSON'], ['process.env.API_KEY', 'API_KEY'],
    ['Пароль: ********', '********'],
  ] as const) {
    expect(shouldWarn(text, [model(text, 'SECRET', value)])).toBe(false);
  }
  const extended = 'YOUR_TOKEN_HERE-private';
  expect(shouldWarn(extended, [model(extended, 'SECRET', 'YOUR_TOKEN_HERE')])).toBe(true);
});

it('does not suppress names, documents, addresses or explicit short sensitive values', () => {
  const cases: [Category, string, string?][] = [
    ['PERSON', 'Ли'], ['PERSON_L2', 'Jean-Marie Example'], ['ADDRESS', 'ул. Тестовая, д. 2'],
    ['ID_NUMBER', '00 01 000000'], ['ID_NUMBER', 'Паспорт 0001', '0001'],
    ['ID_NUMBER', '2 1 0 0 1 2 3 4 5 6'], ['ID_NUMBER', 'OTP: 0001', '0001'],
    ['PHONE', '+1 (202) 555-0184'], ['PHONE', 'Телефон 01234', '01234'],
    ['EMAIL', 'synthetic@example.org'], ['USERNAME', '@example_demo'],
    ['SECRET', 'Пароль: 1234', '1234'], ['SECRET', 'xxxx'], ['FINANCIAL', 'CVV 123', '123'],
    ['DATE_OF_BIRTH', '01.02.1999'], ['SECRET', 'Токен: https://example.org', 'https://example.org'],
  ];
  for (const [category, text, value] of cases) {
    expect(shouldWarn(text, [model(text, category, value)])).toBe(true);
  }
});

it('ignores short numeric noise and fragments of designated checksums only', () => {
  for (const category of ['PHONE', 'ID_NUMBER', 'FINANCIAL', 'PERSON_L2'] as const) {
    expect(shouldWarn('123', [model('123', category)])).toBe(false);
  }
  const digest = 'abcdef01'.repeat(8);
  const text = 'SHA-256: ' + digest;
  expect(shouldWarn(text, [model(text, 'SECRET', 'abcdef'), model(text, 'FINANCIAL', '01')])).toBe(false);
  expect(shouldWarn(text, [model(text, 'SECRET', digest)])).toBe(true);
  expect(shouldWarn(digest, [model(digest, 'SECRET', 'abcdef')])).toBe(true);
  const sensitive = 'Password ' + text;
  expect(shouldWarn(sensitive, [model(sensitive, 'SECRET', 'abcdef')])).toBe(true);
});

it('distinguishes plain links from internal hosts, credentials and partial URL hits', () => {
  for (const category of ['URL', 'URL_L2', 'SECRET'] as const) {
    const link = 'https://docs.example.org/start?lang=en#intro';
    expect(shouldWarn(link, [model(link, category)])).toBe(false);
    for (const text of [
      'https://example.org/invites/code', 'https://example.org/login_link/code',
      'https://example.org/reset_link/code', 'https://example.org/invite_code/code',
      'https://localhost', 'https://test.internal/info', 'https://127.0.0.1',
      'https://demo:fake@example.org', 'https://example.org/?token=test',
      'https://example.org/#access_token=demo', 'https://example.org/reset/demo',
      'https://example.org/?email=demo%40example.org', 'https://example.org/' + 'a'.repeat(32),
    ]) {
      expect(shouldWarn(text, [model(text, category)])).toBe(true);
    }
    const partial = 'https://example.org:8080/?token=demo';
    expect(shouldWarn(partial, [model(partial, category, 'https://example.org')])).toBe(true);
  }
});

it('only ignores complete technical fields classified as IDs', () => {
  for (const [prefix, value] of [
    ['Chrome version ', '123.0.6312.86'],
    ['Версия приложения: ', '10.12.1234.99'],
    ['timestamp: ', '1712345678901'],
    ['Content-Length: ', '12345678'],
    ['ОЗУ: ', '16384 МБ'],
    ['Ошибка в app.', 'js:1234:56'],
  ] as const) {
    const text = prefix + value;
    expect(shouldWarn(text, [model(text, 'ID_NUMBER', value)])).toBe(false);
    expect(shouldWarn(text, [model(text, 'SECRET', value)])).toBe(true);
    const guarded = 'Пароль: ' + text;
    expect(shouldWarn(guarded, [model(guarded, 'ID_NUMBER', value)])).toBe(true);
    const partial = text + '-abc';
    expect(shouldWarn(partial, [model(partial, 'ID_NUMBER', value)])).toBe(true);
  }
  for (const [text, value] of [
    ['version 192.168.10.11', '192.168.10.11'],
    ['Паспорт: timestamp: 1712345678', '1712345678'],
    ['Customer ID: 12345678', '12345678'],
    ['timestamp: 17123456789', '17123456789'],
  ] as const) {
    expect(shouldWarn(text, [model(text, 'ID_NUMBER', value)])).toBe(true);
  }
});

it('requires both merged domains to be plain public links', () => {
  for (const pair of ['example.com and example.org', 'example.com и example.org']) {
    expect(shouldWarn(pair, [model(pair, 'URL_L2')])).toBe(false);
    for (const suffix of ['?token=123', '.internal', '/private']) {
      const partial = pair + suffix;
      expect(shouldWarn(partial, [model(partial, 'URL_L2', pair)])).toBe(true);
    }
  }
  for (const pair of ['example.com и db.internal', 'db.local and example.org']) {
    expect(shouldWarn(pair, [model(pair, 'URL_L2')])).toBe(true);
  }
});

it('retains explicit sensitivity labels on either side of technical fields', () => {
  for (const [field, value] of [
    ['Timestamp: ', '1712345678'],
    ['Content-Length: ', '1234567890'],
  ] as const) {
    for (const label of [
      'пароль', 'номер паспорта', 'Мой номер документа в поле', 'код доступа', 'телефон',
      'password', 'passcode', 'document number', 'passport number',
    ]) {
      for (const text of [label + ' ' + field + value, field + value + ' (' + label + ')']) {
        expect(shouldWarn(text, [model(text, 'ID_NUMBER', value)])).toBe(true);
      }
    }
  }
});

it('keeps internal host labels before or after a merged pair of domains', () => {
  for (const pair of ['stage.test и build.test', 'wiki.example.org and vpn.example.org', 'wiki.example.org и help.example.org']) {
    for (const label of ['Внутренние домены', 'Internal hosts', 'private network']) {
      for (const text of [label + ': ' + pair, pair + ' — ' + label]) {
        expect(shouldWarn(text, [model(text, 'URL_L2', pair)])).toBe(true);
      }
    }
  }
});

it('requires a complete ordinary expression and preserves sensitive context', () => {
  const cases: [Category, string, string][] = [
    ['PHONE', 'new Date(1713456789000)', '713456789000'],
    ['PERSON', 'SELECT item FROM items ORDER BY item', 'ORDER B'],
    ['ID_NUMBER', 'рост с 1250000 до 2500000 штук', '1250000'],
    ['PERSON', 'План поставок', 'План'],
    ['ORG', 'Справка MDN Web Docs', 'N Web'],
    ['URL_L2', 'пример слова', 'р'],
    ['URL', 'https://docs.python.org/3/library/stdtypes.html#str.split', 'https://docs.python.org/3/library/stdtypes.html#str.split'],
  ];
  for (const [category, text, value] of cases) {
    expect(shouldWarn(text, [model(text, category, value)])).toBe(false);
    expect(shouldWarn(text, [model(text, 'SECRET', value)])).toBe(true);
    for (const guarded of ['Мой пароль: ' + text, text + ' (номер паспорта)']) {
      expect(shouldWarn(guarded, [model(guarded, category, value)])).toBe(true);
    }
  }
});

it('preserves lookalikes and unrelated nearby hits', () => {
  const cases: [Category, string, string][] = [
    ['PHONE', 'new Date(17134567890000)', '713456789000'],
    ['ID_NUMBER', 'с 1250000 до 2500000', '1250000'],
    ['PERSON', 'План поставок Петров', 'Петров'],
    ['URL_L2', 'пример.рф', 'р'],
    ['URL', 'https://docs.python.org.local/#str.split', 'https://docs.python.org.local/#str.split'],
    ['URL', 'https://example.org/#section-1.2', 'https://example.org/#section-1.2'],
  ];
  for (const [category, text, value] of cases) {
    expect(shouldWarn(text, [model(text, category, value)])).toBe(true);
  }
});
