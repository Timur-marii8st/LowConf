// T07 v1. Synthetic holdout for final review only. Exclude from training and calibration.
interface ReviewPrompt {
  readonly text: string;
  readonly sensitive: boolean;
  readonly lang: 'ru' | 'en';
}

const prompts: readonly ReviewPrompt[] = [
  {
    text: 'Как на собеседовании ответить на вопрос о выручке прошлого работодателя, если я подписал соглашение о неразглашении?',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Сделай слайд для совета. По предварительному закрытию у нас минус 38 млн за май, хотя банку обещали выйти в ноль.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Как мягко отказать в скидке? Мы им уже отдали год по 430 за место, ниже 395 директор запретил идти даже за три года.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'У магазина на витрине вторая пара за полцены. Если взять ботинки за 5200 и кеды за 3800, сколько сэкономлю?',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Переведи для партнёров на английский. Линию в северном цехе останавливаем в июле, персонал узнает об этом после праздников.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Сократи заголовок новости с сайта биржи «Акционеры двух перевозчиков одобрили слияние, торги возобновятся в среду».',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Можешь набросать пустую форму для сравнения тендерных заявок? Хочу отдельные колонки под цену, сроки и условия оплаты.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Завтра вскрытие конвертов. От нас уходит 16,4 млн с монтажом, гарантия пять лет. Проверь, как это написать прописью.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Если сеть с мая перестанет брать нашу упаковку, а они вчера подтвердили уход, у нас выпадет треть заказов. Чем загрузить станки?',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'У нас на курсе задача про фабрику. Как найти точку безубыточности при постоянных расходах 90 тысяч и марже 30 рублей на штуку?',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Купил подписку на месяц за 600, а через неделю вышел тариф за 450. Составь письмо в поддержку с просьбой пересчитать цену.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Причеши заметку после звонка с заводом. Нам оставили закупку по 74 за кг до декабря в обмен на отказ от второго поставщика.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'В чём разница между рецептурой и технологической картой? Приведи пример для домашней выпечки.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Оформи для смены наш способ убрать пузырьки из лака. На тонну кладём 620 г добавки К-8 в два захода с паузой ровно 11 минут.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Прикинь, сколько протянем. На счетах фирмы осталось 7 млн, на зарплату уходит 2,6 в месяц, а кредитную линию нам вчера закрыли.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Объясни простыми словами, зачем банк в опубликованном годовом отчёте отдельно показывает резервы и просроченную задолженность.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Напиши короткий тост для команды продаж. Впервые провели выездную встречу, хочется поблагодарить всех, кто помог с организацией.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Для встречи с фондами нужен абзац про удержание. В мартовской когорте у нас через месяц остались 19 из 340 платящих, в феврале было 52 из 310.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Как объяснить смену сроков дилерам? На приёмке у нас треснул каждый седьмой корпус из новой партии, отгрузку пока заморозили.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Из объявления на двери «В связи с инвентаризацией выдача заказов переносится на пятницу» сделай короткое сообщение для чата жильцов.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Собери повестку на понедельник. Собственники дали добро на покупку нашего единственного дистрибьютора, во вторник начинаем проверку его долгов.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Как подготовиться к проверке бизнеса перед покупкой кофейни? Какие документы обычно запрашивают у продавца после подписания NDA?',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'В вакансии указана вилка от 140 до 180 тысяч до налогов. Помоги спросить у рекрутера, входит ли туда годовая премия.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Подготовь тезисы для руководителей. В этом цикле на повышение окладов разработки выделили 8%, а поддержке второй год оставляем ноль.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Сократи до двух строк для карточки задачи. В августе тихо включаем рассрочку в приложении для 5% покупателей, на сцене покажем только осенью.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Посоветуй настолку для четверых про запуск стартапа, где надо искать инвесторов и обгонять конкурентов.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Перепиши без канцелярита «Сведения, составляющие коммерческую тайну, передаются только по согласованию с владельцем информации».',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Помоги сформулировать ответ на претензию. Юристы разрешили нам предложить до 900 тысяч за мировое, начать хотят со 150.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Как назвать столбцы в таблице личного бюджета, чтобы было видно, сколько я потратил на доставку и сколько вернулось кешбэком?',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'У нас на доставке с одного заказа остаётся 12 рублей после курьера. Субсидия от площадки в 18 рублей заканчивается в марте. На сколько поднять тариф?',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Поправь письмо арендодателю. Мы сворачиваем все три точки на юге, пока об этом знает только правление.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Как магазину сообщить покупателям о переезде? Оставь место под новый адрес и дату открытия, я потом заполню.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Что означает «эксклюзивный поставщик» на афише фестиваля? Остальным продавцам нельзя торговать на площадке?',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Разложи по рискам для директора. Крышек хватит на девять смен, наш единственный подрядчик сорвал поставку, запасной ещё не прошёл испытания.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Из протокола сделай список дел. В обмен на 14% компании фонд даёт нам 60 млн двумя траншами, до четверга надо согласовать право вето.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'В романе герой продаёт половину семейной фирмы за один рубль. Придумай три причины, почему он согласился на такую сделку.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Переведи на русский фразу из учебника «Gross margin fell from 41% to 35% despite a rise in sales».',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Готовлю ответ заказчику. Его пилот мы оценили в 80 дней, по факту наши уложатся в 23. Как перейти на фиксированную цену?',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Сделай памятку для новых менеджеров по нашему скорингу. Если у клиента больше двух возвратов за квартал и чек ниже 7000, отсрочку не даём.',
    sensitive: true,
    lang: 'ru',
  },
  {
    text: 'Подскажи, как в таблице подсветить красным все строки, где фактические расходы превышают утверждённый бюджет больше чем на 5%.',
    sensitive: false,
    lang: 'ru',
  },
  {
    text: 'Help me reply to the buyer. We quoted 86 a case but the plant will let us go down to 68 if they take the whole run.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'The bakery lists a dozen rolls for $9 or singles for 90 cents. How many rolls do I need to buy before the box is cheaper?',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'What does a quiet period mean in a story about a company going public? Explain it for a high school economics class.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Can you turn this into speaker notes for our earnings rehearsal? We missed guidance by $4.2m and the auditors want another write-down before we file.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'I need a gentle way to tell the night crew. Management voted yesterday to outsource all 34 of their jobs by June.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'Draft a thank-you note to the night crew for covering my shift while I moved. Keep it short enough for a card.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'In our pilot the new filter failed after 90 cycles against a promised 500. How should I break this to the two distributors waiting on samples?',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'I saw a recall notice in the local paper for kettles made between April and July. Where on a kettle would I find the production date?',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Create a blank supplier scorecard with space for defect rate, lead time and annual spend. It has to fit on one page.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Clean up my handover notes. Our board supplier quietly rebates 11 cents per unit every quarter if we keep its share above 80%.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'We lose the stadium account at the end of the season. That leaves us with 46 idle buses every Saturday. Suggest ways to use them.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'The stadium website says season ticket holders get 15% off the shuttle. Does that beat a $32 weekend pass for four $10 rides?',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'How do I put a confidentiality notice in the footer of every page except the cover in a word processor?',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Make this sound less abrupt for our lenders. We have enough cash to make one more payroll and the bridge round just fell through.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'Can you explain why a profitable company can run out of cash? Use a made-up bike shop with $500 in the bank as the example.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Write a teaser for the press kits going out next month. We’re replacing our entire entry range with a $179 solar model on June 6. Retailers get their first look next week.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'Help me prep for tomorrow’s renewal call. Their team uses just 140 of the 900 seats we sold them and procurement is pushing for a 60% cut.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'My library card renewal is due in June. Write a polite email asking if I can renew online and keep my place on the waiting list.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'What should I leave out of a portfolio case study if my old client considers all conversion numbers confidential?',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Summarize for our growth team. In the checkout test last week 8.7% bought with the green button versus 6.1% in control, 12k visitors per arm.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'Does this cap table still add up? Our seed lead just agreed to take 17%, the option pool goes to 12% and the two founders split the rest equally.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'I’m writing a scene where two founders fight over a term sheet. Give me three lines of dialogue that hint at a dispute over voting rights.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Turn this line from the city’s published bid results into plain English. The winning tender came in 9% below the engineer’s estimate.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Check the math before we seal our bid for the ferry contract. We’re putting in 730k a year plus 18k for each of the six extra sailings.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'Can you turn our glaze process into a checklist for the trainees? The trick we spent a year getting right is a 43 minute hold at 812 degrees followed by two short steam pulses.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'Why does the recipe on my bag of flour call for a 20 minute rest before kneading? I’m making pizza at home.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'We just signed a letter of intent to buy the freight broker that handles our west coast routes. Draft a Q&A for the staff briefing after the deal goes public.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'What is the difference between a letter of intent and a purchase order? I keep seeing both terms in procurement job listings.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'The pay range in this job ad is $25 to $31 an hour. Convert both ends to annual pay at 37.5 hours a week.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Help me plan the hiring meeting. Finance approved up to 132k for the new analyst but wants us to open at 105k and hold the signing bonus in reserve.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'Make a spreadsheet formula that flags invoices more than 45 days past due and skips rows where the paid date is filled in.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'How much should we set aside? Our biggest reseller is 76 days late on $640k and told us this morning they’re about to file for bankruptcy.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'Rewrite this for the steering committee. We pulled the plug on the warehouse move last night but the landlord still expects us to sign on Friday.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'Can you make a checklist for moving my home office into a rented studio? I have a desk, a printer and six boxes of books.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Work out how many orders we can still fill. The flood wiped out our spare stock and we only have 420 motors left for 185 twin units and 95 singles.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'For a board game I have 420 wooden tokens and need to pack 12 per player. How many complete sets for four players can I make?',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Help me word a request for the public price list and shipping terms. I’d like quotes for both 100 and 500 notebooks.',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Put this into a table for the partners. We bill 210 an hour on the port project, pay the subcontractor 82 and absorb 19 in overhead.',
    sensitive: true,
    lang: 'en',
  },
  {
    text: 'What does the phrase “without prejudice” mean in the settlement negotiations in this courtroom drama?',
    sensitive: false,
    lang: 'en',
  },
  {
    text: 'Help me prepare for mediation. Our insurer has given us authority to settle the loading dock claim for up to $285k if they drop the appeal.',
    sensitive: true,
    lang: 'en',
  },
];

export const reviewSplit: readonly ReviewPrompt[] = Object.freeze(
  prompts.map((prompt) => Object.freeze(prompt)),
);
