import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { scanLocal } from '../engine/scan';
import { shouldWarn } from './index';

const origin = `chrome-extension://${'a'.repeat(32)}`;
async function readAsset(url: string) {
  if (url !== origin + '/newmean/model_q4e.onnx' && url !== origin + '/newmean/tokenizer.web.json') {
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
