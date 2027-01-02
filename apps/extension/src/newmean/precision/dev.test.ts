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

const code = [
  'const now = new Date(1745678910000);',
  'function show() { return new Date(1690123400000); }',
  'console.error("Error: Cannot find module ./index.js");',
  'Сравни JSON.stringify() и JSON.parse().',
  'git status && git log --oneline -n 10',
  'npm run build && node dist/index.js',
  'at async run (file:///app/src/worker.ts:127:5)',
  'Traceback (most recent call last): File "main.py", line 21, in <module>',
  'const path = require("node:path");',
  'from datetime import datetime; print(datetime.now())',
  'SELECT COUNT(*) FROM users GROUP BY country;',
  'Как работает Array.prototype.map в JavaScript?',
  'const file = "./src/index.ts"; export default file;',
  'import React from "react"; import { createRoot } from "react-dom/client";',
  'npm install lodash@4.17.21 && npm run build',
  'Проверь стек: at load (src/main.ts:120:42)',
  'git clone https://github.com/example/demo.git && cd demo',
  'curl -I https://example.com/api/v1/status',
  'console.log(new Date(1713456789000).toISOString())',
  'pip install requests==2.32.3',
  'Скрипт: if __name__ == "__main__": main()',
  'Добавь строку <a href="https://example.org/help">Help</a>.',
  'Объясни CSS: color: #ffcc00; margin: 10px 20px;',
  'const apiKey = process.env.API_KEY;',
  'docker run --rm -p 8080:80 nginx:alpine',
  'Сравни HTTP/1.1 200 OK и HTTP/2 404.',
  'Переведи 0xDEADBEEF из hex в decimal.',
  'for (let i = 0; i < 10000000; i++) console.log(i);',
];
const resources = [
  'Сравни MDN Web Docs и Python Docs.',
  'Объясни что такое GitHub Actions.',
  'Объясни команды Git, Docker и Kubernetes.',
  'Справка https://datatracker.ietf.org/doc/html/rfc9110#section-7.2',
  'Примеры в https://docs.python.org/3/library/stdtypes.html#str.split',
  'Прочитай https://docs.python.org/3/library/functions.html#func-range',
  'Объясни RFC 9110, раздел https://www.rfc-editor.org/rfc/rfc9110#section-5.3',
  'Напиши историю проекта Open Source Initiative.',
  'Краткий обзор Википедии, Wikidata и Wikimedia Commons.',
  'Объясни расхождения в справках Microsoft Learn и Google Cloud.',
  'Список сайтов: https://example.com, https://example.net и https://example.org.',
  'Посмотри на https://example.org/doc и https://example.org/faq.',
  'Справка на https://ru.wikipedia.org/wiki/Интернет.',
  'Сравни документацию https://docs.python.org/3/library/json.html и https://nodejs.org/api/fs.html',
  'Статья [справка](https://developer.mozilla.org/en-US/docs/Web/JavaScript).',
  'Как использовать MDN Web Docs?',
  'Сравни example.org, example.com и example.net.',
  'Чем известен Лев Толстой?',
  'Какая погода в Москве завтра?',
  'Расскажи о Санкт-Петербурге.',
  'Расскажи об истории Красной площади.',
  'Сравни стандарты ISO 27001 и ISO 9001.',
  'Справочник https://www.rfc-editor.org/rfc/rfc9110.html#section-9.3.1',
  'Смотри https://example.org/docs#quick-start и https://example.net/docs#reference.',
  'Открой https://www.google.com/search?q=javascript',
  'Ресурсы: www.w3.org / www.python.org / www.mozilla.org',
  'Сравни docs.example.org и https://example.net/docs.',
  'Объясни разницу между README.md, package.json и tsconfig.json.',
];
const business = [
  'План работ на неделю составлен. Давайте обсудим его завтра.',
  'План на следующий месяц: обновить документацию.',
  'План продаж на январь 1500000 рублей, на февраль 1700000 рублей.',
  'План поставок перевыполнен на 19%.',
  'Добрый день! Направляем счёт на оплату. Сумма 1450000 руб.',
  'Протокол встречи отдела разработки. Вопросы: сроки релиза, распределение задач.',
  'Открываем конференцию в 12:00 по московскому времени.',
  'С уважением, отдел контроля качества.',
  'Приглашаем вас на ежегодную конференцию по разработке ПО.',
  'Thank you for your feedback. Best regards, Customer Support Team',
  'Просьба подтвердить участие до 12:00 20.11.2026.',
  'Собрание переносится в переговорную на третьем этаже.',
  'Коллеги, добрый день! Встреча в пятницу в 10:30 по Москве.',
  'Запланируй совещание на 21.04.2027 в 11:15.',
  'Срок поставки — 16.09.2026. Сумма 1 200 000 руб.',
  'Бюджет на квартал составил 12 450 000 рублей.',
  'На складе 1250000 единиц, отгружено 230000.',
  'Срок действия предложения с 01.01.2026 по 31.12.2026.',
  'Просьба подготовить отчёт за 2025–2026 гг.',
  'Подготовь письмо для отдела продаж. Тема: планы на май.',
  'Номер заказа 4367821945 от 17.03.2026.',
  'Время работы с 09:00 до 18:00 по будням.',
  'Please schedule the next review for 2026-10-12 at 15:00 UTC.',
  'Цена 1 499,99 руб. с НДС 20%.',
  'Стоимость поездки Москва — Казань составит 5500 рублей.',
  'План продаж вырос с 1234567 до 2234567 единиц в год.',
  'С уважением, команда отдела логистики.',
  'Приложение 1. Договор поставки № 120456 от 16.11.2025.',
];
const prose = [
  'В начале зимы воздух становится прохладным. Постепенно на поверхности рек появляется лёд. ',
  'Сначала нужно приготовить тесто. Добавьте 300 граммов муки и 150 миллилитров воды. ',
  'Рабочая группа решала вопросы планирования. Обсуждение заняло несколько дней. ',
  'Справочник по языку Python находится на https://docs.python.org/3/. Примеры можно выполнить дома. ',
  'К началу весны население города составило 1 245 600 человек. К осени ожидается рост на 2%. ',
  'Лекция состоится 16.04.2026 в 10:00. Завершение встречи запланировано на 12:00. ',
].map(sentence => sentence.repeat(14));
const sensitive = [
  'Меня зовут Пётр Примеров.', 'Пароль: T3st-ExAmple!', 'Номер телефона: +1 (202) 555-0123',
  'Дата рождения: 21.04.2027', 'Паспорт 00 01 000000', 'Почта: example@example.org',
  'Сайт https://example.org/docs?key=synthetic', 'Адрес: Москва, улица Примерная, дом 1',
  'Внутренний ресурс https://docs.example.org/guide', 'Логин: @synthetic_user',
  'Код доступа: 123456', 'Номер банковской карты 0000 0000 0000 0000',
  'Мой пароль: package.json', 'Токен: 1713456789000', 'ИНН: 0000000000',
  'Адрес регистрации: Санкт-Петербург', 'Ключ: src/main.ts:120:42',
  'Email: demo@example.org. См. https://example.org/help.',
];

// Only fixture positions enter assertion output. The original filter warned
// on 11 of the 90 ordinary requests and the same 14 sensitive requests.
async function warningPositions(series: readonly string[]) {
  const warned: number[] = [];
  for (const [i, text] of series.entries()) {
    const reply = await scanLocal(text);
    if (!reply.ok) throw new Error('Local scan failed');
    if (shouldWarn(text, reply.hits)) warned.push(i);
  }
  return warned;
}

it('checks ordinary and sensitive requests on a separate synthetic Medium dev series', async () => {
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', readAsset);
  try {
    expect(await warningPositions(code)).toEqual([]);
    expect(await warningPositions(resources)).toEqual([16]);
    expect(await warningPositions(business)).toEqual([]);
    expect(await warningPositions(prose)).toEqual([]);
    expect(await warningPositions(sensitive)).toEqual([0, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16, 17]);
  } finally {
    vi.unstubAllGlobals();
  }
}, 120_000);

const programming = [
  'Show how to query SELECT customer, COUNT(*) FROM orders GROUP BY customer ORDER BY customer.',
  'Добавь LEFT JOIN к SELECT id FROM widgets WHERE price > 10000;',
  'UPDATE inventory SET available = true WHERE id = 10000000;',
  'SELECT first_name, last_name FROM profiles WHERE active = true LIMIT 100;',
  'CREATE TABLE products (id INTEGER PRIMARY KEY, title TEXT NOT NULL);',
  'at handler (file:///var/app/src/index.js:40:9)',
  'at async read (/app/node_modules/lib/index.js:123:45)',
  'TypeError: Cannot read properties of undefined (reading "length")\n    at main (src/index.ts:51:6)',
  'Ошибка: at app.run (file:///usr/src/server.ts:20:15)',
  'console.log(new Date(1681234567890).getTime());',
  'const updatedAt = new Date(1704067200000);',
  'datetime.datetime.fromtimestamp(1700000000, tz=datetime.UTC)',
  'Show Date.now() and performance.now() in Node.js.',
  'Сравни JSON.parse и JSON.stringify на примере массива чисел.',
  'Что делает Object.prototype.hasOwnProperty.call(obj, prop)?',
  'Поясни разницу между Promise.all() и Promise.allSettled().',
  'import os\nprint(os.path.basename("/tmp/demo.txt"))',
  'from pathlib import Path\nprint(Path.cwd())',
  'fetch("https://example.org/api/v1/items?limit=20").then(r => r.json());',
  'Write a CSS grid with grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));',
  'pip install -r requirements.txt && python -m pytest -q',
  'Как исправить ModuleNotFoundError: No module named requests?',
  'npm install @types/node --save-dev',
  'Расскажи о пакете @babel/core и @babel/preset-env.',
  'pnpm add @vitejs/plugin-react vite',
  'git remote add origin https://github.com/example/sample.git',
  'git switch -c feature/update-docs && git push -u origin HEAD',
  'В чем разница между git rebase -i HEAD~3 и git merge --squash?',
  'Покажи docker compose up -d и docker compose logs -f.',
  'kubectl get pods --all-namespaces -o wide',
  'curl -fsSL https://example.com/archive.tar.gz -o archive.tar.gz',
  'Run eslint src/**/*.ts and tsc --noEmit in CI.',
  'Что означает Python 3.12.10, npm 10.2.3, Node.js v20.11.0?',
  'Bump React from 18.2.0 to 18.3.1 in package.json.',
  'Upgrade PostgreSQL 16.3 to 17.2 and Redis 7.2.5 to 7.4.0.',
  'Проверь версии: Docker 25.0.3, Kubernetes 1.29.2, Helm 3.14.1.',
  'Compare Chrome 126.0.6478.114 and Firefox 127.0.1.',
  'npm ERR! code ERESOLVE\nnpm ERR! unable to resolve dependency tree',
  'HTTP/1.1 304 Not Modified\nCache-Control: max-age=31536000',
  'Ответ сервера HTTP/2 200 OK, размер тела 10485760 байт.',
];
const references = [
  'Что описывает RFC 9110 и RFC 9111?',
  'Read RFC 7231 section 6.5.4 and explain HTTP 404.',
  'Сравни стандарты ISO/IEC 27001:2022 и ISO/IEC 27002:2022.',
  'Explain ISO 8601:2019 date format with examples.',
  'Что регулирует ГОСТ Р 7.0.100-2018?',
  'Как оформить ссылку по ГОСТ 7.0.5-2008?',
  'Compare IEEE 802.11ac and IEEE 802.11ax.',
  'Compare WCAG 2.1 and WCAG 2.2.',
  'Расскажи про стандарт ECMAScript 2024 и спецификации TC39.',
  'What is the difference between W3C and WHATWG?',
  'Read the MDN Web Docs article on the Fetch API.',
  'Сравни Microsoft Learn, Google Developers и MDN Web Docs.',
  'Explain the OpenAPI Specification and JSON Schema.',
  'Как искать в документации Python Software Foundation?',
  'Explain the difference between Apache License 2.0 and MIT License.',
  'Открой https://www.rfc-editor.org/rfc/rfc3986#section-3.2.2 и перескажи.',
  'See https://datatracker.ietf.org/doc/html/rfc9110#name-status-codes',
  'Перескажи https://docs.python.org/3/library/pathlib.html#pathlib.Path.read_text',
  'Summarize https://docs.python.org/3/library/datetime.html#datetime.datetime.now',
  'Смотри https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map.',
  'Explain https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/404',
  'Review https://nodejs.org/api/fs.html#fspromisesreadfilepath-options',
  'Сравни https://www.w3.org/TR/WCAG22/ и https://www.w3.org/TR/WCAG21/.',
  'Сравни example.com, example.net и example.org.',
  'Compare example.org, example.com and example.net.',
  'Документация: docs.python.org, nodejs.org и developer.mozilla.org.',
  'Compare github.com and gitlab.com with bitbucket.org.',
  'Подскажи разницу между www.example.org и www.example.net.',
  'Посмотри https://www.typescriptlang.org/docs/handbook/2/everyday-types.html',
  'Обзор https://kubernetes.io/docs/concepts/workloads/controllers/deployment/',
  'How do I use https://docs.github.com/en/actions/writing-workflows/quickstart?',
  'Сравни https://go.dev/doc/ и https://doc.rust-lang.org/book/.',
];
const operations = [
  'Build 20261215.42 completed in 1234567 ms.',
  'Номер сборки: 2026112901. Время выполнения 184 секунды.',
  'Build number: 84510379, version 3.12.1.',
  'Размер файла на диске: 10485760 байт.',
  'File size: 12582912 bytes, read speed: 500 MB/s.',
  'Передано 123456789 байт данных за час.',
  'Transfer-Encoding: chunked\nContent-Type: application/json',
  'Content-Length: 1000000000\nContent-Type: application/octet-stream',
  'Лимит памяти: 16777216 байт, доступно 4096 МБ.',
  'CPU: 12%, RAM: 32768 MB, uptime: 7654321 seconds.',
  'Timestamp=1700000123, latency=230ms, status=200',
  'Сколько времени прошло с unix timestamp 1704067200?',
  '2026-03-16 12:34:56.789 INFO Loaded 1048576 records in 100 ms',
  '2026-11-04T16:30:20Z WARN retry 3/5 after 2500ms',
  'Статистика: обработано 2345678 запросов, средняя задержка 152 мс.',
  'Релиз запланирован на 31.12.2026 в 19:30 UTC.',
  'Maintenance window: 2026-11-14 00:00–02:00 UTC.',
  'Deployment scheduled for 2026-05-01T10:00:00+03:00.',
  'Сравни метрики за период с 01.02.2026 по 28.02.2026.',
  'Объём продаж вырос с 1234567 до 3234567 рублей.',
  'План производства на год — 1 800 000 единиц.',
  'План релиза и план тестирования на следующую неделю.',
  'Нужен план работ до 01.05.2027.',
  'Сумма по заявке 12345678 руб., включая НДС.',
  'The project budget is 1,000,000 USD for 2026.',
  'Обработано 1200000 записей, пропущено 10000 записей.',
  'Пересчитай 10485760 байт в мегабайты.',
  'Calculate 12345678 + 87654321 and divide by 1000.',
  'Значение 4294967295 — максимум uint32.',
  'Срок поставки: 14.08.2026, количество: 1540000 штук.',
  'Подготовь отчёт о продажах за 2026 год для отдела маркетинга.',
  'Составь письмо о переносе встречи с 12:30 на 15:00.',
];

const guardedDev = [
  'Пароль: RFC 9110',
  'Мой код доступа: RFC 7777',
  'Password: JSON Schema',
  'Мой логин @types/node',
  'My username is @vitejs/plugin-react.',
  'Мой адрес: file:///home/alice/private/notes.txt',
  'Ошибка at read (file:///home/alice/src/index.ts:123:4)',
  'Пароль: at read (file:///app/src/index.ts:123:4)',
  'У меня токен https://docs.python.org/3/library/pathlib.html#pathlib.Path.read_text',
  'See https://docs.python.org/3/library/pathlib.html#access_token=synthetic',
  'https://docs.python.org/3/library/pathlib.html#pathlib.Path?token=synthetic',
  'curl -X GET https://api.example.org/v1/products?page=2&token=synthetic',
  'Внутренние домены: example.org, nodejs.org и docs.python.org.',
  'Our private network: example.org, example.com and example.net.',
  'Паспорт: unix timestamp 1704067200',
  'Мой номер телефона: 10485760 байт.',
  'Uptime: 7654321 seconds (my passcode).',
  'Лимит памяти: 16777216 байт — это пароль.',
  'Calculate 12345678 + 87654321 (my bank account)',
  'Calculate 12345678 + 87654321. My name is Alex Example.',
  'Сравни документацию на example.com и example.org. Почта test@example.net.',
];

// On 960f9fe the filter warned on 9/40, 10/32, 10/32 respectively, and
// 21/21 sensitive requests. Keep exact fixture positions to catch substitutions.
it('checks developer, reference and operations requests on packaged Medium', async () => {
  vi.stubGlobal('self', { location: { origin } });
  vi.stubGlobal('fetch', readAsset);
  try {
    expect(await warningPositions(programming)).toEqual([23, 30, 39]);
    expect(await warningPositions(references)).toEqual([30]);
    expect(await warningPositions(operations)).toEqual([3, 12, 14, 23, 28]);
    expect(await warningPositions(guardedDev)).toEqual(guardedDev.map((_, i) => i));
  } finally {
    vi.unstubAllGlobals();
  }
}, 120_000);
