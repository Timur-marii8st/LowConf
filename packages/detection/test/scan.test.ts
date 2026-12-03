import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import type { Finding } from '@lovconf/contracts';
import { describe, expect, it, vi } from 'vitest';
import { scan } from '../src';

const github = 'ghp_' + 'Fake'.repeat(9);
const githubFineGrained = 'github_pat_' + 'A'.repeat(22) + '_' + 'b'.repeat(59);
const skToken = 'sk-proj-' + 'Fake_12345'.repeat(2);
const pem = '-----BEGIN PRIVATE KEY-----\r\nU1lOVEhFVElDX09OTFk=\r\n-----END PRIVATE KEY-----';
const inn10 = '9900123450';
const inn12 = '990012345668';
const noFindings = { ok: true, value: [] };

function expectFinding(text: string, value: string, rule: Pick<Finding, 'ruleId' | 'kind' | 'severity'>) {
  const start = text.indexOf(value);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(scan(text)).toEqual({ ok: true, value: [{ ...rule, start, end: start + value.length }] });
}

describe('scan rules', () => {
  it.each([
    ['api.assign', 'API_TOKEN', 'HIGH', 'API_TOKEN=SyntheticDemo42', 'SyntheticDemo42'],
    ['api.assign', 'API_TOKEN', 'HIGH', '{"api_key": "Fake.TEST~Api42=="}', 'Fake.TEST~Api42=='],
    ['api.assign', 'API_TOKEN', 'HIGH', "Use api_key='SyntheticDemo42'.", 'SyntheticDemo42'],
    ['api.bearer', 'API_TOKEN', 'HIGH', 'Authorization: Bearer DemoToken_42', 'DemoToken_42'],
    ['api.github', 'API_TOKEN', 'HIGH', github, github],
    ['api.github', 'API_TOKEN', 'HIGH', githubFineGrained, githubFineGrained],
    ['api.sk', 'API_TOKEN', 'HIGH', skToken, skToken],
    ['key.pem', 'PRIVATE_KEY', 'CRITICAL', pem, pem],
    ['password.assign', 'PASSWORD', 'HIGH', 'export password=fake-secret', 'fake-secret'],
    ['password.assign', 'PASSWORD', 'HIGH', 'пароль: "тест 😀 e\u0301 "', 'тест 😀 e\u0301 '],
    ['password.assign', 'PASSWORD', 'HIGH', "'pwd': 'fake with spaces'", 'fake with spaces'],
    ['password.assign', 'PASSWORD', 'HIGH', 'Use password="DemoSecret". Then continue.', 'DemoSecret'],
    ['email.ascii', 'EMAIL', 'MEDIUM', 'Почта 😊 demo+test@example.invalid.', 'demo+test@example.invalid'],
    ['phone.ru', 'PHONE', 'MEDIUM', 'Телефон +7 (999) 000-00-00.', '+7 (999) 000-00-00'],
    ['phone.ru', 'PHONE', 'MEDIUM', '8-999-000-00-00', '8-999-000-00-00'],
    ['phone.ru', 'PHONE', 'MEDIUM', '+7 (999) 000-00-00 доб. 123', '+7 (999) 000-00-00'],
    ['inn.checksum', 'INN', 'MEDIUM', 'ИНН: ' + inn10, inn10],
    ['inn.checksum', 'INN', 'MEDIUM', 'ИНН: ' + inn12, inn12],
    ['passport.ru.label', 'PASSPORT_RU', 'HIGH', 'Паспорт РФ № 99 00 345678', '99 00 345678'],
    ['passport.ru.label', 'PASSPORT_RU', 'HIGH', 'passport_ru=9900-345678', '9900-345678'],
    ['host.internal', 'INTERNAL_HOST', 'MEDIUM', 'https://test.SERVICE.INTERNAL:1234/', 'test.SERVICE.INTERNAL'],
  ] as const)('reports %s with the original span in %s', (ruleId, kind, severity, text, value) => {
    expectFinding(text, value, { kind, severity, ruleId });
  });

  it.each([
    ['api.assign', 'request_id=SyntheticDemo42 api_key=short apiToken=YOUR_API_TOKEN_HERE'],
    ['api.assign reference', 'API_KEY=process.env.MY_SECRET auth_token=your-api-token'],
    ['api.bearer', 'Bearer short and accessibility bearer YOUR_API_TOKEN_HERE'],
    ['api.github', github.slice(0, -1) + ' (' + github + '7) ' + githubFineGrained.slice(0, -1)],
    ['api.sk', 'sk-proj-' + 'A'.repeat(19) + ' х' + skToken],
    ['key.pem public key', pem.replaceAll('PRIVATE KEY', 'PUBLIC KEY')],
    ['key.pem mismatched labels', pem.replace('END PRIVATE KEY', 'END RSA PRIVATE KEY')],
    ['key.pem invalid body', pem.replace('U1lOVEhFVElDX09OTFk=', 'U1lOVEhFVElDX=9OTFkA')],
    ['key.pem missing footer', pem.slice(0, pem.indexOf('-----END'))],
    ['password.assign without context', 'Use a password manager and keep my_password=x internally.'],
    ['password.assign placeholders', 'password=<redacted> passwd=$SYNTHETIC password=" changeme "'],
    ['password.assign references', 'password=${SYNTHETIC} pwd="process.env.PASSWORD"'],
    ['password.assign escaped newline', 'password="fake\\npassword"'],
    ['password.assign multiline value', 'password="fake\npassword"'],
    ['password.assign merged tokens', 'password="fake"suffix'],
    ['password.assign quoted concatenation', 'password="DemoSecret" + "DemoSuffix"'],
    ['password.assign quoted expression', 'password="DemoSecret".trim()'],
    ['api.assign quoted concatenation', "api_key='SyntheticDemo42'\t+\n'DemoSuffix'"],
    ['email.ascii invalid labels', 'demo..test@example.invalid and demo@-example.invalid'],
    ['email.ascii malformed domain', 'demo@example.invalid_label demo@example.invalid.3'],
    ['email.ascii Unicode local name', 'тест@example.invalid эdemo@example.invalid'],
    ['phone.ru country and length', '+1 (999) 000-00-00 +7 (999) 000-00-000'],
    ['phone.ru separators', '+7 (999 000-00-00 and +8 999 000-00-00'],
    ['inn.checksum invalid digit', '9900123451 990012345669 990012345678'],
    ['inn.checksum zeros and boundaries', '0000000000 X' + inn10 + ' ' + inn12 + '2'],
    ['passport.ru.label without label', 'Document 99 00 345678 passport9900-345678'],
    ['passport.ru.label invalid number', 'паспорт 00 00 345678; паспорт 99 00 000000; паспорт 99 00 3456789'],
    ['host.internal public domain', 'a.internal.example.invalid a.internal_label localhost'],
    ['host.internal invalid DNS labels', '-name.internal bad_.local ſervice.internal'],
  ])('ignores a hard negative for %s', (_, text) => {
    expect(scan(text)).toEqual(noFindings);
  });

  it.each([..."!#$&'*/=?^`{|}~"])('ignores an email suffix after %s in the local part', (character) => {
    expect(scan('demo' + character + 'test@example.invalid')).toEqual(noFindings);
  });
});

describe('scan contract', () => {
  it('accepts empty input and the complete 32768-unit input', () => {
    expect(scan('')).toEqual(noFindings);
    const email = 'demo@example.invalid';
    const padding = MAX_TEXT_LENGTH - email.length - 1;
    const text = '😀'.repeat(Math.floor(padding / 2)) + ' '.repeat(padding % 2 + 1) + email;
    expect(text.length).toBe(MAX_TEXT_LENGTH);
    expectFinding(text, email, { kind: 'EMAIL', severity: 'MEDIUM', ruleId: 'email.ascii' });
    expect(scan(text + ' ')).toEqual({ ok: false, code: 'INPUT_LIMIT' });
  });

  it('enforces value and label length limits without partial matches', () => {
    const password = '😀'.repeat(128);
    expectFinding('password="' + password + '"', password, {
      kind: 'PASSWORD', severity: 'HIGH', ruleId: 'password.assign',
    });
    expect(scan('password="' + password + 'a"')).toEqual(noFindings);
    expect(scan('password=' + 'a'.repeat(257))).toEqual(noFindings);
    expect(scan('Bearer ' + 'A'.repeat(257))).toEqual(noFindings);
    expect(scan('sk-' + 'A'.repeat(201))).toEqual(noFindings);
    expect(scan('d'.repeat(65) + '@example.invalid')).toEqual(noFindings);
    expect(scan('a'.repeat(64) + '.internal')).toEqual(noFindings);
  });

  it('orders overlaps by start, descending end, kind and rule ID', () => {
    const prefix = 'e\u0301😀 пароль="';
    const email = 'demo@fake.internal';
    const value = email + ' synthetic';
    const tokenLabel = '"\napi_key=';
    const text = prefix + value + tokenLabel + github;
    const start = prefix.length;
    const tokenStart = start + value.length + tokenLabel.length;
    const result = {
      ok: true,
      value: [
        { start, end: start + value.length, kind: 'PASSWORD', severity: 'HIGH', ruleId: 'password.assign' },
        { start, end: start + email.length, kind: 'EMAIL', severity: 'MEDIUM', ruleId: 'email.ascii' },
        { start: start + 5, end: start + email.length, kind: 'INTERNAL_HOST', severity: 'MEDIUM', ruleId: 'host.internal' },
        { start: tokenStart, end: text.length, kind: 'API_TOKEN', severity: 'HIGH', ruleId: 'api.assign' },
        { start: tokenStart, end: text.length, kind: 'API_TOKEN', severity: 'HIGH', ruleId: 'api.github' },
      ],
    };
    expect(scan(text)).toEqual(result);
    expect(scan('another test')).toEqual(noFindings);
    expect(scan(text)).toEqual(result);
  });

  it('keeps different kinds with exactly matching ranges', () => {
    const text = 'паспорт: ' + inn10;
    const start = text.length - inn10.length;
    expect(scan(text)).toEqual({
      ok: true,
      value: [
        { start, end: text.length, kind: 'INN', severity: 'MEDIUM', ruleId: 'inn.checksum' },
        { start, end: text.length, kind: 'PASSPORT_RU', severity: 'HIGH', ruleId: 'passport.ru.label' },
      ],
    });
  });

  it('removes exact duplicate findings', () => {
    const text = 'api_token=SyntheticDemo42';
    const matches = [...text.matchAll(/=(SyntheticDemo42)/dgu)];
    const matchAll = vi.spyOn(String.prototype, 'matchAll')
      .mockReturnValueOnce([...matches, ...matches].values());
    try {
      expectFinding(text, 'SyntheticDemo42', { kind: 'API_TOKEN', severity: 'HIGH', ruleId: 'api.assign' });
    } finally {
      matchAll.mockRestore();
    }
  });

  it('fails with only a static code when a span splits a surrogate pair', () => {
    const invalidMatches = 'xy'.matchAll(/(y)/dgu);
    const matchAll = vi.spyOn(String.prototype, 'matchAll').mockReturnValueOnce(invalidMatches);
    try {
      expect(scan('😀')).toEqual({ ok: false, code: 'INVALID_SPAN' });
    } finally {
      matchAll.mockRestore();
    }
  });

  it('fails with only a static code when a detector throws', () => {
    const matchAll = vi.spyOn(String.prototype, 'matchAll').mockImplementationOnce(() => {
      throw new Error('Text that must stay inside the test');
    });
    try {
      expect(scan('Synthetic input')).toEqual({ ok: false, code: 'DETECTOR_ERROR' });
    } finally {
      matchAll.mockRestore();
    }
  });

  it.each([
    ('demo@' + 'a.b.'.repeat(45) + 'local1 ').repeat(200).slice(0, MAX_TEXT_LENGTH),
    ('password="' + 'a'.repeat(256) + '\n').repeat(150).slice(0, MAX_TEXT_LENGTH),
    ('-----BEGIN PRIVATE KEY-----\n' + ('A'.repeat(125) + '\n').repeat(300)).slice(0, MAX_TEXT_LENGTH),
    '8'.repeat(MAX_TEXT_LENGTH),
  ])('completes on adversarial input at the limit %#', (text) => {
    expect(text.length).toBe(MAX_TEXT_LENGTH);
    expect(scan(text)).toEqual(noFindings);
  });
});
