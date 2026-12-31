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
    expect(await warningPositions(code)).toEqual([6]);
    expect(await warningPositions(resources)).toEqual([16]);
    expect(await warningPositions(business)).toEqual([]);
    expect(await warningPositions(prose)).toEqual([]);
    expect(await warningPositions(sensitive)).toEqual([0, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16, 17]);
  } finally {
    vi.unstubAllGlobals();
  }
}, 120_000);
