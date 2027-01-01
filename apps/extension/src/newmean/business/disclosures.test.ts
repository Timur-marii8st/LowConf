import { describe, expect, it } from 'vitest';
import { detectBusiness } from './index';

// Independently written synthetic contrasts. Report only indices on failure.
const cases = {
  restrictions: [
    ['Эмбарго до 17.04\nПартнёр — Снежок', 'Эмбарго до 17.04'],
    ['Embargoed until 12 June\nSupplier: Zephyr', 'Embargoed until 12 June'],
    ['Перефразируешь под NDA: закрываем склад в Перми?', 'Как составить NDA?'],
    ['Can you rewrite this confidential note: switching vendors?', 'Can you write a confidential note?'],
    ['Подписали NDA, поставщиком станет «Лунный бархат»', 'Подписали NDA на 3 года'],
    ['Не для печати: код проекта — Рогалик', 'Что значит «не для печати»?'],
    ['Между нами, переносим завод в Песочный', 'Между нами подписан договор'],
    ['Эмбарго до среды\nПокупатель — «Синий тмин»', 'Когда снимут эмбарго?'],
    ['Strictly between us, replacing the vendor with Ochre', 'Keep this between us'],
    ['Under embargo until Friday\nPartner: Orange Mist', 'Embargo lifted on Friday'],
    ['NDA-protected pricing is pay per use', 'NDA is a confidentiality agreement'],
    ['Not for circulation: bidder shortlist includes Pine', 'Not for circulation'],
    ['Internal only\nSwitching to Pine', 'Internal only\nWhat are tenders?'],
  ],
  economics: [
    ['Выручка ООО «Утёс» — 78000', 'Выручка ООО «Утёс» за 2024 год'],
    ['Выручка за июль составила 730 тысяч', 'Опубликована выручка за июль 730 тысяч'],
    ['Внутренний отчёт\nОтток: 21,3', 'Открытый отчёт\nОтток: 21,3'],
    ['Как сократить наш CAC с 820 до 650?', 'Как вычислить CAC для 8 групп?'],
    ['План EBITDA на квартал 710000', 'Публичный план EBITDA на квартал 710000'],
    ['Q2 sales hit 18000', 'Q2 sales forecast'],
    ['Our cash flow fell to 55000', 'How do I forecast cash flow?'],
    ['Is our net retention of 74 sustainable?', 'Is net retention of 74 sustainable?'],
    ['Internal KPIs\nActive users: 7312', 'Sample KPIs\nActive users: 7312'],
    ['Our P&L shows an operating loss of 88k', 'Our published P&L shows an operating loss of 88k'],
  ],
  commercial: [
    ['Можем дать клиенту «Сирень» скидку 16%?', 'Как рассчитать скидку в 16%?'],
    ['Ставка для «Сирени» 4100 в час', 'Ставка по публичной оферте 4100 в час'],
    ['Для АО «Туман» согласовали эксклюзивность', 'Обсудим эксклюзивность'],
    ['Нижняя граница цены — 27000', 'Что означает нижняя граница цены?'],
    ['На торгах ниже 36000 не идём', 'Начало торгов в 12 часов'],
    ['Цена заявки на конкурс — 48000', 'Принимаем заявки на конкурс до 13 мая'],
    ['Тендерная заявка: 670000', 'Тендер №156'],
    ['Our bid for the tender is all-inclusive', 'How do we write a bid?'],
    ['Can we hold the customer rebate at 14%?', 'Can we offer a public rebate of 14%?'],
    ['Quoted Pine 950 per seat', 'Quoted a line from chapter 950'],
    ['Our fallback price is 11000', 'What is a fallback price?'],
    ['The supplier agreed to exclusivity', 'Explain supplier exclusivity'],
    ['The RFP bid amount is 72000', 'RFP 42000 is open for submissions'],
  ],
  plans: [
    ['Планируем сократить 64 сотрудника', 'Планируем сократить 64 предложения'],
    ['В апреле выводим на рынок «Рысь»', 'В апреле идем на рынок'],
    ['Готовим выход на рынок Чили в мае', 'Обсудим выход на рынок Чили'],
    ['Внутренний план: закрываем офис в Омске', 'Внутренний план работы'],
    ['Переговоры о покупке доли в «Тёрне»', 'Что такое покупка доли?'],
    ['Our next product is codenamed Amber', 'What is a product codename?'],
    ['We are entering the Finnish market in October', 'We study the Finnish market in October'],
    ['We plan to lay off 80 people', 'We plan to meet 80 people'],
    ['We intend to acquire Moon Moss', 'We intend to acquire new skills'],
    ['Our expansion plan: opening a plant in Riga', 'Our expansion plan'],
  ],
  methods: [
    ['Наш алгоритм ранжирования использует время простоя', 'Объясни алгоритм ранжирования'],
    ['Фирменная рецептура: смешать пыльцу и мел', 'Учебная рецептура: смешать пыльцу и мел'],
    ['Ноу-хау — выдерживаем смесь в вакууме', 'Как защитить ноу-хау?'],
    ['Режим обжига: 620 °C', 'Прогноз погоды: 22 °C'],
    ['Our scoring model weights recency twice', 'How do scoring models work?'],
    ['Our formula uses resin instead of wax', 'Our formula for area'],
    ['Curing temperature: 108 °C', 'Room temperature: 18 °C'],
    ['Proprietary blend contains jasmine oil', 'What is a proprietary blend?'],
  ],
} as const;

describe('disclosure contrasts', () => {
  for (const [area, pairs] of Object.entries(cases)) {
    it(area, () => {
      const missed: number[] = [];
      const flagged: number[] = [];
      pairs.forEach(([fact, control], i) => {
        if (!detectBusiness(fact).length) missed.push(i);
        if (detectBusiness(control).length) flagged.push(i);
      });
      expect({ missed, flagged }).toEqual({ missed: [], flagged: [] });
    });
  }
});

it('ignores restrictions and headings without a disclosed fact', () => {
  const controls = [
    'Internal use only',
    'Внутренние данные: не разглашать',
    'NDA: do not disclose the price',
    'Статья 1: что такое NDA',
    'Our weather forecast is 72 degrees',
    'Скидка для «всех» 30%',
    'Тендерное предложение от 1 апреля',
  ];
  expect(controls.filter((s) => detectBusiness(s).length).length).toBe(0);
});

it('carries one internal heading without including it in the UTF-16 span', () => {
  const header = '🔐 Internal use only\r\n';
  const fact = 'Switching to Pine';
  expect(detectBusiness(header + fact + '\nSwitching to Oak')).toEqual([
    { start: header.length, end: header.length + fact.length },
  ]);
});
