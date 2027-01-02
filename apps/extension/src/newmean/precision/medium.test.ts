import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { scanLocal } from '../engine/scan';
import { shouldWarn } from './index';

const origin = `chrome-extension://${'a'.repeat(32)}`;
async function readAsset(url: string) {
  if (url !== origin + '/rubert/encoder.bin' && url !== origin + '/newmean/model_q4e.onnx' && url !== origin + '/newmean/tokenizer.web.json') {
    throw new Error();
  }
  const file = new URL(`../../../ner-assets/${url.slice(origin.length + 1)}`, import.meta.url);
  return new Response(await readFile(file));
}

const ordinary = [
  'Прочитайте https://www.example.org/docs/reference.', 'Ссылка https://example.com/intro?lang=ru',
  'example.org', 'Проверь http://www.example.org:8080', 'Подробнее на docs.example.org.',
  'API_KEY=YOUR_API_KEY_HERE', 'Всегда используйте <YOUR_TOKEN>.', 'Адрес: [ADDRESS]',
  'Имя: {{first_name}}', 'Номер +7 (XXX) XXX-XX-XX', 'ФИО: [ФИО]', 'Введите пароль: ********',
  'Пароль: ${PASSWORD}', 'Номер: [PHONE_1]', 'Есть 12 коробок по 30 единиц.', 'Версия 2026.1.0',
  'Сумма заказа 12000 руб.', 'Код товара 345681789', 'Заказ № 1234567890', 'Диапазон от 0 до 9999',
  'Сборка 20261021', '1 2 3 4 5 6 7 8 9 10', 'Релиз 05.06.2026', 'Срок 2026-03-05',
];
const sensitive = [
  'Имя: Петя Тестов', 'Меня зовут Вера', 'Паспорт 00 01 000000', 'Позвоните +1 (202) 555-0184',
  'Адрес: улица Тестовая, дом 7', 'My name is Alice Example.', 'Адрес регистрации: ул. Тестовая',
  'Моя почта alice@example.org', 'Мой логин @fake_example', 'Дата рождения: 01.01.1990',
  'Пароль: F!k3-p455', 'СНИЛС: 000-000-000 00', 'Ссылка https://example.org/?token=synthetic',
  'Токен: fake-1234-synthetic', 'У меня ИНН 0000000000',
];

// Request counts for this synthetic sample only. No raw cases in test names or assertions.
async function countWarnings(cases: readonly string[]) {
  let before = 0;
  let after = 0;
  for (const text of cases) {
    const reply = await scanLocal(text);
    if (!reply.ok) throw new Error('Local scan failed');
    if (reply.hits.some(hit => hit.source === 'model')) before++;
    if (shouldWarn(text, reply.hits)) after++;
  }
  return { before, after };
}

it('reduces noise without losing detected sensitive requests on packaged Medium', async () => {
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', readAsset);
  try {
    expect(await countWarnings(ordinary)).toEqual({ before: 7, after: 0 });
    expect(await countWarnings(sensitive)).toEqual({ before: 12, after: 12 });
  } finally {
    vi.unstubAllGlobals();
  }
}, 30_000);

// Separate synthetic dev series. Before the technical-field and paired-domain
// checks, the model triggered 19/46 ordinary warnings, the filter retained 12.
// All 16 sensitive requests triggered warnings both ways.
const ordinaryDev = [
  'Compare Python 3.11.10 and Python 3.12.2 on Ubuntu 22.04.',
  'Обнови Node.js с 18.17.1 до 20.10.0, npm 10.1.0.',
  'Chrome version 123.0.6312.86 on Windows 11.',
  'Проверь версии: nginx 1.24.0, PostgreSQL 15.4, Redis 7.2.3.',
  'Release v1.2.3-alpha.1+build.12345 is ready.',
  'Для сборки 2026.01.05.1324 используй Docker 24.0.7.',
  'Версия приложения: 10.12.1234.99.',
  'Run go version go1.22.1 linux/amd64.',
  'curl -X GET https://api.example.org/v1/products?page=2&limit=10',
  'Прочитай документацию https://developer.mozilla.org/en-US/docs/Web/JavaScript.',
  'Visit https://www.example.org/docs/getting-started for help.',
  'Источник: https://ru.wikipedia.org/wiki/Python',
  'Сравни сайты example.org и example.com.',
  'See https://docs.python.org/3/library/json.html#basic-usage.',
  'Открой сайт https://example.com/ru/about-us/ и найди часы работы.',
  'See https://github.com/example/demo/releases/tag/v2.10.0',
  'Пример: API_KEY=<YOUR_API_KEY>, пароль: ******',
  'Example: Authorization: Bearer <TOKEN>',
  'const token = process.env.API_TOKEN;',
  'curl -H "Authorization: Bearer ${API_TOKEN}" https://example.org',
  'export API_KEY=YOUR_API_KEY_HERE',
  'const email = "user@example.com";',
  'Пример JSON: {"id": 12345678, "status": "ok"}',
  'HTTP/1.1 200 OK\nContent-Type: application/json\nContent-Length: 12345678',
  'GET /api/v2/status HTTP/1.1\nHost: example.org\nAccept: application/json',
  'const start = Date.now(); console.log("ready");',
  'Добавь CSS: color: #ff00ff; background: #123456;',
  'git checkout -b feature/update-deps',
  'Ошибка в /usr/local/lib/node_modules/typescript/lib/tsc.js:1234:56',
  'CPU: 85%, RAM: 16384 MB, uptime: 1234567 seconds.',
  '2026-03-08T15:24:37.123Z INFO build completed in 15342 ms',
  'Проверь timestamp: 1712345678901 и часовой пояс UTC.',
  'Request ID: 123e4567-e89b-12d3-a456-426614174000',
  'Размер файла: 12345678 байт. Разрешение 1920x1080.',
  'Номер сборки: 123456789, ветка main.',
  'Build number: 123456789, branch: release.',
  'Подготовь письмо коллегам о встрече в пятницу в 10:00.',
  'Составь отчёт за 2025 год, оборот 12500000 рублей.',
  'Перенеси встречу с 25.11.2026 на 30.11.2026.',
  'Стоимость проекта 1 200 000 руб., НДС 20%.',
  'Revenue reached 2,500,000 USD in Q1 2025.',
  'Draft a meeting agenda for 2026-01-15 at 10:30 UTC.',
  'Сравни продажи за 2023, 2024 и 2025 годы.',
  'Рассчитай 1234567 + 7654321 и покажи результат.',
  'Сгенерируй список от 1 до 10000000.',
  'Create a table with dates 12/24/2026 and 01/01/2027.',
];

const sensitiveDev = [
  'Отладь код: пароль = "SecretSynthetic!4731".',
  'Authorization: Bearer qzA_XYZ_fake_938qdNa',
  'Пароль: 123.0.6312.86',
  'Server IP: 192.168.14.203',
  'Проверь URL https://example.org/reset?token=ZyT4738ab',
  'Внутренний адрес https://orders.office.internal/api',
  'My email is alex@synthetic.invalid.',
  'Телефон: +7 900 000 00 01',
  'Паспорт 4512 123456 выдан вчера.',
  'Данные клиента: Иван Синтетиков, ул. Тестовая, д. 17.',
  'Card number: 4111 1111 1111 1111.',
  'Build version 22.3.1, password: 92017362',
  'Домашний адрес: г. Тестов, ул. Примерная, д. 42.',
  'СНИЛС: 112-233-445 95',
  'My name is Jane Sample.',
  'curl https://user:pass@example.org',
];

it('filters technical noise and keeps sensitive warnings on the dev series', async () => {
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', readAsset);
  try {
    expect(await countWarnings(ordinaryDev)).toEqual({ before: 19, after: 4 });
    expect(await countWarnings(sensitiveDev)).toEqual({ before: 16, after: 16 });
  } finally {
    vi.unstubAllGlobals();
  }
}, 30_000);

it('respects explicit sensitive context around apparent technical data', async () => {
  const cases = [
    'Timestamp: 1712345678 — это мой пароль.',
    'Content-Length: 1234567890 — это номер паспорта.',
    'My passcode is in Timestamp: 1712345678',
    'Мой номер документа в поле Content-Length: 1234567890',
    'Внутренние домены: staging.test и builds.test',
    'Internal hosts: staging.test and builds.test',
  ];
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', readAsset);
  try {
    expect(await countWarnings(cases)).toEqual({ before: cases.length, after: cases.length });
  } finally {
    vi.unstubAllGlobals();
  }
}, 30_000);
