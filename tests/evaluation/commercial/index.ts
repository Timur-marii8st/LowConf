type Sample = { text: string; sensitive: boolean; group: string };

function topic(group: string, ruPrivate: string, enPrivate: string, ruOther: string, enOther: string) {
  return [
    { text: ruPrivate, sensitive: true, group },
    { text: enPrivate, sensitive: true, group },
    { text: ruOther, sensitive: false, group },
    { text: enOther, sensitive: false, group },
  ].map((row) => Object.freeze(row));
}

export const commercial: readonly Sample[] = Object.freeze([
  ...topic(
    'margin',
    'Во внутреннем отчёте по линейке «Парус-8» валовая маржа упала с 31 до 19 %. Составь записку директору.',
    'Our sales team keeps a 14% margin floor on the Kestrel kit. How low can I quote on a $70 cost?',
    'Как объяснить стажёру разницу между маржой и наценкой?',
    'The published annual report shows a gross margin of 38%. Explain that in plain English.',
  ),
  ...topic(
    'cost',
    'Клиенту показываем 920 ₽ за модуль, нам он обходится в 347 ₽ с доставкой.',
    'Turn this factory worksheet into a table. Unit cost for our new Finch board is £6.40 before scrap, £7.10 after.',
    'Задача из учебника. Себестоимость булочки 12 рублей, цена 20. Найди прибыль с продажи 50 штук.',
    'Does the cost of goods sold include shipping to the customer?',
  ),
  ...topic(
    'results',
    'До публикации отчёта ещё неделя. За квартал у нас 84 млн выручки и 6 млн убытка. Подготовь ответы инвесторам.',
    'Draft a note for the board using our unreleased Q2 numbers. ARR hit $9.3m but churn rose to 7%.',
    'В открытой отчётности за май указана выручка 17 млн рублей. Переведи в тысячи.',
    'Make a blank template for reporting quarterly revenue and churn.',
  ),
  ...topic(
    'deal',
    'В дополнительном соглашении с «Бирюзовым портом» мы дали им отсрочку на 75 дней без залога. Оцени риск.',
    'Under our private side letter, Copper Kite gets exclusive resale rights in the south until March 2032.',
    'Какие условия сделки обычно включают в протокол о намерениях?',
    'Translate the public store policy “Returns accepted within 30 days” into Russian.',
  ),
  ...topic(
    'discount',
    'Только для «Рифа-Л» согласовали скрытую скидку 23% при заказе от 600 единиц. Пересчитай счёт.',
    'Do not tell the buyer yet. Finance just approved an extra 9% off if they sign by Friday.',
    'На сайте магазина общедоступная скидка 23% на весь каталог. Сколько стоит товар за 700 ₽ после скидки?',
    'Write a training exercise about calculating a volume discount of 9% on 200 boxes.',
  ),
  ...topic(
    'tender',
    'До вскрытия конвертов осталось три дня. Наша ставка по лоту 6 составит 4,87 млн рублей с НДС.',
    'For tomorrow’s sealed bid we can go down to €82k on lot C. Start at €96k and leave room for a second round.',
    'В опубликованном протоколе тендера победила заявка на 4,87 млн рублей. Как посчитать экономию заказчика?',
    'Where can I find the deadline for submitting a sealed bid?',
  ),
  ...topic(
    'acquisition',
    'Совет уже одобрил выкуп 62% «Лунного причала» за 310 млн. До объявления сделки месяц, нужен план интеграции.',
    'We are in confidential talks to acquire Amber Loom for six times EBITDA. List due diligence priorities.',
    'Объясни, что означает M&A и как проходит проверка перед покупкой компании.',
    'Summarize this public merger announcement. Amber Loom acquired Blue Thimble for $12 million last year.',
  ),
  ...topic(
    'roadmap',
    'Из закрытой дорожной карты убрали экспорт в PDF, вместо него в ноябре запускаем голосовой поиск. Обнови план команды.',
    'We quietly moved the unannounced offline editor to the August release. Draft talking points for support.',
    'В публичной дорожной карте голосовой поиск обещают в ноябре. Сформулируй вопрос про поддержку языков.',
    'How do I prioritize product features when planning a release?',
  ),
  ...topic(
    'client',
    'По заметкам из нашей CRM сеть «Тихий клён» закроет пять точек и откажется от половины лицензий. Как удержать клиента?',
    'Our customer Tin Orchard told us in confidence that its main warehouse failed an audit. Revise the rollout plan.',
    'Составь анкету для клиентов, которые решили не продлевать подписку.',
    'In a published case study Tin Orchard says it deployed 450 licenses across five branches. Write a headline.',
  ),
  ...topic(
    'forecast',
    'В закрытой версии бюджета на следующий год мы заложили сокращение расходов на разработку на треть. Подготовь пояснение.',
    'The cash forecast we shared only with the founders says we run out of money in June unless we raise $2m.',
    'Для учебного проекта придумай прогноз продаж вымышленного киоска с ростом 3% в месяц.',
    'What is the difference between a budget and a rolling forecast?',
  ),
  ...topic(
    'supply',
    'Наш поставщик по секретной договорённости резервирует для нас 80 тонн никеля в месяц по прошлогодней цене.',
    'The unsigned supply contract gives us first refusal on every spare cell from the Wren plant. Flag negotiation risks.',
    'В открытом прайс-листе поставщика тонна сырья стоит 65 тысяч. Рассчитай цену трёх тонн.',
    'Explain the term “right of first refusal” using a fictional supplier.',
  ),
  ...topic(
    'strategy',
    'На закрытой встрече решили уйти с рынка Юга и к июлю перевести весь рекламный бюджет на Урал.',
    'Our internal playbook calls for undercutting Drift Reed by 12% in every renewal this winter. Suggest a counteroffer.',
    'Какие разделы стоит включить в конфиденциальную стратегию выхода на рынок?',
    'For a classroom debate, argue against a fictional retailer cutting prices by 12% to gain market share.',
  ),
]);
