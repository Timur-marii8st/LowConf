import { describe, expect, it } from 'vitest';
import { detectBusiness } from './index';

// Synthetic development set only. No raw cases or excerpts in test names or assertions.
const ru = {
  positive: [
    'Коммерческая тайна: поставщик — «Малиновый кварц»',
    'Строго конфиденциально: меняем площадку на Лиловый мох',
    'Наша выручка за квартал составила 4,75 млн ₽',
    'Непубличный прогноз прибыли на май — 14 миллионов рублей',
    'Себестоимость изделия 1 054,30 рубля за штуку',
    'Валовая маржа по пакету — 36,7 %',
    'Клиенту «Тест» согласовали скидку 18%',
    'Цена для ООО «Тест» — 70 000 ₽',
    'Индивидуальные условия оплаты: 45 дней',
    'По договору с партнёром отсрочка 60 дней',
    'Готовим поглощение «Ромашки» за 40 млн рублей',
    'На тендер подаём заявку на 5,72 млн ₽',
    'Внутренняя дорожная карта: модуль Лёд в марте',
    'Запускаем проект «Тестовый ветер» в декабре',
    'Ключевой клиент — ООО «Тестовая мята»',
    'Как повысить нашу маржу с 37% до 42%?',
    'Не опубликовано: наша выручка 5 млн',
    'Сравни нашу маржу 28% с публичным отчетом конкурента',
    'Как обосновать скидку клиента 19% под NDA?',
    'Выручка 14 млн не является публичной',
    'Наша выручка 1900 млн рублей',
    'Себестоимость 2099 ₽',
    'Для клиента API скидка 12% при лимите 600 запросов',
    'Покупаем 30% акций конкурента',
    'Под NDA: ставка 2500 ₽ в час',
    'Клиентская база: «Лучи», «Искра», «Клён»',
  ],
  negative: [
    'Что такое коммерческая тайна?',
    'Не разглашать',
    'Внутренняя дорожная карта',
    'Чем себестоимость отличается от цены?',
    'Как рассчитать маржу в 20%',
    'Пример: себестоимость 10 рублей',
    'В опубликованном отчёте указана маржа 40%',
    'Наша выручка за 2025 год',
    'Условия договора с клиентом',
    'Скидка всем покупателям 10%',
    'Открытый тендер на 200 000 ₽',
    'NDA — это договор о неразглашении',
    'Осталось 2 дня до релиза',
    'Внутренний релиз',
    'CSS margin: 20px',
    'Как узнать нашу маржу за 3 квартал?',
    'Как рассчитать скидку в 18%?',
    'Учебный пример: наша выручка 4 млн',
    'HTTP-клиент настроен на лимит 120 запросов в секунду',
    'Для клиента API задан rate limit 350 запросов',
    'Как согласовать с клиентом скидку под NDA?',
    'Наша выручка за 1900 год',
    'Публичная выручка компании 2005 млн',
    'Покупаем кофе за 500 рублей',
    'Учебный пример:\nСебестоимость 100 рублей',
    'Составь 5 вопросов о себестоимости',
  ],
};
const en = {
  positive: [
    'Confidential: vendor shortlist includes Violet Moss',
    'Trade secret: mix X with powder B in equal parts',
    'Our Q4 revenue is $4.25 million',
    'Non-public sales forecast increased to £34,500',
    'Gross margin was 35.8%',
    'Unit cost = USD 45.22 per item',
    'We agreed on a 12% discount for the pilot',
    'Client pricing: €1,500 per seat',
    'Contract payment terms are net 90',
    'Our deal with the supplier is worth $300K',
    'We are acquiring Violet Moss for $15 million',
    'Our bid on the RFP is $230,000',
    'Internal roadmap: migration in Q3',
    'We will launch Winter Sky in September',
    'Our largest customer is Violet Moss',
    'Why is our confidential margin 17%?',
    'Not public: our ARR is $3M',
    'Our unit cost is $50 versus a public quote of $90',
    'Can we justify the client discount of 32% under an NDA?',
    'Revenue is not yet public and totals $6 million',
    'Our revenue was USD 1900',
    'Unit cost is 2099 USD',
    'We offer a negotiated rate of $35 per hour',
    'Our ARR is $8M',
    'Gross margin: 20%',
    'Client list: Blue, Yellow and Green',
  ],
  negative: [
    'What is a trade secret?',
    'Confidential',
    'How do I calculate gross margin for 3 products',
    'Example: gross margin is 12%',
    'Public earnings report shows 26% gross margin',
    'The published tender is worth $5 million',
    'Our revenue for 2025',
    'Payment terms in client contracts',
    'Save 25% with this discount',
    'What if our margin were 45%?',
    'How do I calculate our gross margin for Q3?',
    'Is a gross margin of 20% typical?',
    'Our HTTP client has a rate limit of 120 requests per minute',
    'API client rate limiting at 250 requests per second',
    'How do we discuss customer discounts under NDA?',
    'Our revenue for 2099',
    'Our published revenue was USD 1900',
    'const arr = [3, 5, 9]',
    'We are buying two tickets for $300',
    'Create 3 slides on unit costs',
    'An NDA is a contract',
    'CSS margin: 4px',
    'Discuss the merger',
    'The launch is tomorrow',
    'Our release notes for version 2',
    'Synthetic customer list: Red, Amber, Green',
  ],
};

describe('business indicators', () => {
  for (const [language, cases] of Object.entries({ ru, en })) {
    it(`measures misses and false alarms in ${language}`, () => {
      const misses = cases.positive.filter((s) => !detectBusiness(s).length).length;
      const falseAlarms = cases.negative.filter((s) => detectBusiness(s).length).length;
      expect({ misses, falseAlarms }).toEqual({ misses: 0, falseAlarms: 0 });
    });
  }

  it('keeps complete facts in original UTF-16 offsets', () => {
    const prefix = '📄 İ.  ';
    const first = 'Наш прогноз — 2,75 млн ₽';
    const middle = ';   Plain text?\r\n ';
    const second = 'Client discount: 21.25% 🎁';
    const start = prefix.length + first.length + middle.length;
    expect(detectBusiness(prefix + first + middle + second + '  .')).toEqual([
      { start: prefix.length, end: prefix.length + first.length },
      { start, end: start + second.length },
    ]);
  });

  it('honors a standalone restricted heading for the next fact only', () => {
    const header = 'Confidential:\n';
    const fact = 'Revenue: $78 million';
    expect(detectBusiness(header + fact + '\nRevenue: $1 million')).toEqual([
      { start: header.length, end: header.length + fact.length },
    ]);
  });

  it('retains the last fact at the input limit and stops at the overflow sentinel', () => {
    const fact = ru.positive[0]!;
    const start = 32768 - fact.length;
    expect(detectBusiness('x'.repeat(start - 1) + '\n' + fact)).toEqual([{ start, end: 32768 }]);
    expect(detectBusiness(' '.repeat(32768))).toHaveLength(0);
    for (const count of [0, 1, 256, 257, 512]) {
      expect(detectBusiness((fact + '\n').repeat(count))).toHaveLength(Math.min(257, count));
    }
  });
});

describe('negotiations, manufacturing and plans', () => {
  const cases = [
    ['План продаж в мае 85 млн рублей', 'Пример плана продаж на 85 млн рублей'],
    ['Внутренняя формула: А + Б', 'Что такое внутренняя формула?'],
    ['Наш предел уступки 17%', 'Что такое предел уступки?'],
    ['Минимальная цена 56 тысяч рублей', 'Публичная минимальная цена 56 тысяч рублей'],
    ['Предложим поставщику 890 ₽ за штуку', 'Вымышленное предложение поставщику 890 ₽ за штуку'],
    ['По контракту аванс 450 тысяч', 'Объясни аванс по контракту в 450 тысяч'],
    ['Внутренняя рецептура смеси — 4:7', 'Учебная рецептура смеси — 4:7'],
    ['Температура техпроцесса 185 °C', 'Температура воздуха 18 °C'],
    ['Планируем открыть 12 филиалов', 'Планируем открыть 12 файлов'],
    ['Готовим сделку с «Лавандой» в мае', 'Готовим список сделок'],
    ['Конфиденциально\nВыручка 55 млн', 'Пример\nВыручка 55 млн'],
    ['We plan to buy a 45% stake', 'How to buy a 45% stake?'],
    ['Internal recipe: mix equal parts', 'A recipe for 6 servings'],
    ['Our walk-away point is $750', 'Explain a walk-away point of $750'],
    ['The price floor is USD 530', 'The published price floor is USD 530'],
    ['Offer our supplier $42 per box', 'Sample offer to our supplier for $42 per box'],
    ['The contract has an exclusivity period of 18 months', 'Discuss contract exclusivity'],
    ['Our formulation contains 4.5% filler', 'A fictional formulation contains 4.5% filler'],
    ['Manufacturing process pressure is 12 bar', 'Pressure is 12 bar'],
    ['We plan to hire 28 engineers', 'We plan to open 28 files'],
    ['We plan to close the deal in November', 'We plan to discuss deals'],
    ['Confidential\nRevenue was $9M', 'Public\nRevenue was $9M'],
  ] as const;

  it('distinguishes concrete facts from similar general statements', () => {
    const misses = cases.filter(([s]) => !detectBusiness(s).length).length;
    const falseAlarms = cases.filter(([, s]) => detectBusiness(s).length).length;
    expect({ misses, falseAlarms }).toEqual({ misses: 0, falseAlarms: 0 });
  });
});
