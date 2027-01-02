// Private classifier input only. Length and spelling can change, so findings must
// always use the source fragment. All lookup tables are built from constants.
function buildDictionary() {
  const forms = new Map<string, string>();
  function paradigm(words: string, cut: number, endings: string) {
    for (const word of words.split(' ')) {
      const stem = word.slice(0, word.length - cut);
      for (const ending of endings.split('|')) forms.set(stem + ending, word);
    }
  }
  paradigm('тендер контракт договор тариф аванс бюджет клиент партнер поставщик подрядчик заказчик конкурент инвестор оклад филиал склад алгоритм коэффициент', 0,
    '|а|у|ом|е|ы|и|ов|ам|ами|ах');
  paradigm('цена предоплата зарплата формула рецептура', 1, 'а|ы|е|у|ой|ою|ам|ами|ах');
  paradigm('скидка сделка ставка отсрочка закупка поставка выручка наценка отгрузка', 1, 'а|и|е|у|ой|ам|ами|ах');
  paradigm('прибыль себестоимость стоимость рентабельность', 1, 'ь|и|ью|ей|ям|ями|ях');
  paradigm('условие соглашение предложение сокращение слияние увольнение поглощение', 1, 'е|я|ю|ем|и|й|ям|ями|ях');
  paradigm('доля', 1, 'я|и|е|ю|ей|ям|ями|ях');
  paradigm('маржа', 1, 'а|и|е|у|ой|ам|ами|ах');
  paradigm('согласовать утвердить подписать одобрить решить', 2, 'ть|л|ла|ли|ло');
  for (const word of ['скидка', 'сделка', 'ставка', 'отсрочка', 'закупка', 'поставка', 'отгрузка']) {
    forms.set(word.slice(0, -2) + 'ок', word);
  }
  for (const ending of ['лся', 'лась', 'лись']) forms.set('договори' + ending, 'договориться');

  // Only unambiguous adjacent swaps in the closed vocabulary plus selected
  // frequent misspellings. Never fuzzy-match arbitrary names or identifiers.
  const mistakes = new Map<string, string>([
    ['скика', 'скидка'], ['скидкуу', 'скидка'], ['скидк', 'скидка'],
    ['догвор', 'договор'], ['тендерр', 'тендер'], ['маржаа', 'маржа'],
    ['себестоимоть', 'себестоимость'], ['утвердли', 'утвердить'],
    ['конфеденциально', 'конфиденциально'], ['соглосовали', 'согласовать'],
  ]);
  for (const [form, lemma] of forms) {
    if (form.length < 6) continue;
    for (let i = 1; i < form.length; i++) {
      const swap = form.slice(0, i - 1) + form[i] + form[i - 1] + form.slice(i + 1);
      const previous = mistakes.get(swap);
      mistakes.set(swap, previous === undefined || previous === lemma ? lemma : '');
    }
  }

  const jargon = new Map<string, string>();
  function aliases(lemma: string, words: string) {
    for (const word of words.split(' ')) jargon.set(word, lemma);
  }
  aliases('скидка', 'дисконт дисконта дисконтом скидос скидоса скидкуха');
  aliases('предложение', 'оффер оффера офферу оффером офер');
  aliases('зарплата', 'зп зарплатка');
  aliases('стоимость', 'ценник ценнику ценника ценником прайс прайса прайсу прайсом');
  aliases('поставщик', 'поставан поставана поставану');
  aliases('бюджет', 'бюджетик бабки бабла бабло');
  aliases('себестоимость', 'себес себеса себесу себестоимка');
  aliases('договор', 'договорняк договорняка');
  aliases('продажи', 'сейлз сейлзы сейлзам');
  aliases('согласовать', 'заапрувили апрувнули согласнули');
  aliases('коммерческое предложение', 'кп');
  aliases('тыс', 'косарь косаря косарей штук штуки штуку тыщ тыща тыщи тыщах');
  aliases('млн', 'лям ляма лямов лямами лямчик мульт мульта мультов лимон лимона лимонов');
  aliases('млрд', 'лярд лярда лярдов ярд ярда ярдов');
  aliases('USD', 'бакс бакса баксов баксами зеленых');
  aliases('руб', 'рэ рубасов деревянных');

  const numerals = new Map<string, number>();
  function numbers(start: number, step: number, words: string) {
    words.split(' ').forEach((word, i) => numerals.set(word, start + step * i));
  }
  numbers(0, 1, 'ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать');
  numbers(20, 10, 'двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто');
  numbers(100, 100, 'сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот');
  numbers(1, 1, 'одна две');
  numbers(1.5, 0, 'полтора полторы');
  numbers(1, 1, 'одного двух трех четырех пяти шести семи восьми девяти десяти');

  const units = new Map<string, string>();
  for (const row of [
    'млн миллион миллиона миллионов миллионами миллиону миллионах',
    'млрд миллиард миллиарда миллиардов миллиардами миллиарду миллиардах',
    'тыс тысяча тысячи тысяч тысячу тысячами тысячах',
    'руб рубль рубля рублей рублях рублями ₽',
    'USD usd доллар доллара долларов долларах долларами $',
    'EUR eur евро €', '% процент процента процентов процентами',
  ]) {
    const unit = row.slice(0, row.indexOf(' '));
    for (const variant of row.split(' ')) units.set(variant, unit);
  }

  function words(pattern: string) {
    return new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:${pattern})(?![\p{L}\p{N}_])`, 'u');
  }

  const cues = {
    terms: words('цена|стоимость|тариф|скидка|договор|контракт|сделка|ставка|аванс|предоплата|отсрочка|условие|закупка|поставка|тендер|соглашение|предложение|наценка|торг[а-я]*|переговор(?:ы|ов|ам|ами|ах|ный|ная|ные)|эксклюзив[а-я]*|комисси[а-я]*|откат[а-я]*|уступ[а-я]*|бонус[а-я]*|демпинг[а-я]*|маржинальн[а-я]*|оптов[а-я]*|закупочн[а-я]*|постоплат[а-я]*|прайс[а-я]*|аукцион[а-я]*|продадим|продаем|берем за|отдаем за'),
    operations: words('слияние|поглощение|сокращение|увольнение|филиал|склад|отгрузка|поставка|оклад|зарплата|поставщик|подрядчик|конкурент|стратег[а-я]*|инвест[а-я]*|выкуп[а-я]*|приобр[а-я]*|покупа[а-я]*|закрыва[а-я]*|закро[а-я]*|открыва[а-я]*|откро[а-я]*|выводим|выходим|рын[ок][а-я]*|запус[а-я]*|релиз[а-я]*|продукт[а-я]*|проект[а-я]*|реорганиз[а-я]*|сокра[тщ][а-я]*|увол[а-я]*|найм[а-я]*|нан[яи][а-я]*|штат[а-я]*|сотрудник[а-я]*|персонал[а-я]*|директор[а-я]*|логистик[а-я]*|маршрут[а-я]*|отгруз[а-я]*|партия|завод[а-я]*|мощност[а-я]*|дорожн[а-я]* карт[а-я]*|баз[а-я]* клиент[а-я]*'),
    knowhow: words('алгоритм|коэффициент|формула|рецептура|ноу[ -]хау|рецепт[а-я]*|техкарт[а-я]*|технологи[а-я]*|техпроцесс[а-я]*|катализатор[а-я]*|производств[а-я]*|смес[а-я]*|сплав[а-я]*|реагент[а-я]*|ингредиент[а-я]*|пропорци[а-я]*|порог[а-я]*|скоринг[а-я]*|параметр[а-я]*|состав(?:а|ом|е|ы)?|смеш[аи][а-я]*|нагрева[а-я]*|добавляем|выдерживаем|дозиров[а-я]*|концентрац[а-я]*'),
    financial: words('маржа|выручка|прибыль|себестоимость|рентабельность|бюджет|наценка|оборот[а-я]*|убыт[а-я]*|расход[а-я]*|доход[а-я]*|ликвидност[а-я]*|финанс[а-я]*|кассов[а-я]*|продаж[а-я]*|отток[а-я]*|конверси[а-я]*|прогноз[а-я]*|маржинальн[а-я]*|затрат[а-я]*|дебитор[а-я]*|ebitda|ltv|cac|mrr|arr|фот|pnl'),
    secrecy: words('внутренн[а-я]*|закрыт[а-я]* (?:данные|условие|план|список)|тайн[а-я]*|коммерческ[а-я]* тайн[а-я]*|секрет[а-я]*|конфиденц[а-я]*|служебн[а-я]*|эмбарго|nda|дсп|непубличн[а-я]*|неопубликован[а-я]*|неанонсирован[а-я]*|между нами|по[ -]тихому|без огласки|под грифом|никому|до (?:анонса|релиза|объявления|публикации)|только для (?:своих|команды|руководства)|не (?:для|разглаш[а-я]*|афишир[а-я]*|раскрыв[а-я]*|объяв[а-я]*|публику[а-я]*|показыв[а-я]*|говор[а-я]*|вынос[а-я]*|свети[а-я]*)'),
    hypothetical: words('например|пример(?:а|ы|ом|е|ов)?|допустим|предположим|представь[а-я]*|условн[а-я]*|вымышлен[а-я]*|учебн[а-я]*|шаблон[а-я]*|образец|тестов[а-я]*|демонстрационн[а-я]*|гипотетич[а-я]*|придумай[а-я]*|если бы|что если|синтетическ[а-я]*|в теории|для тренировки'),
    routine: words('встреч[а-я]*|созвон[а-я]*|совещани[а-я]*|календар[а-я]*|напомни[а-я]*|приглаш[а-я]*|повестк[а-я]*|расписани[а-я]*|переговорк[а-я]*|презентаци[а-я]*|отформатир[а-я]*|распечат[а-я]*|проверь орфографию|отпуск[а-я]*|семейн[а-я]*|обед[а-я]*|ужин[а-я]*|билет[а-я]*|погод[а-я]*|купон[а-я]*|магазин[а-я]*|духовк[а-я]*'),
    specific: words('ооо|пао|зао|ао|ип|выше|ниже|дешевле|дороже|лимит[а-я]*|миним[а-я]*|максим[а-я]*|предел[а-я]*|потолок|потолка|не (?:более|выше|ниже|меньше|больше)|крайн[а-я]*|резервн[а-я]*|квартал[а-я]*|доля'),
  };

  const assertion = words('согласовал[аио]?|согласован[а-я]*|договорил[а-я]*|утвердил[аио]?|утвержден[а-я]*|решил[аио]?|подписал[аио]?|подписан[а-я]*|одобрил[аио]?|подтвердил[аио]?|зафиксировал[аио]?|выбрали|приняли|обещали|предложили|даем|дали|уступим|оставляем|платим|снизим|отдаем|берем|выходим|выводим|назначили|назначаем|выиграли|покупаем|продаем|продадим|закрываем|открываем|запускаем|увольняем|сокращаем|выкупаем|переходим|отгружаем|переносим|вложим|выделили|получили|составил[аио]?|вырос[а-я]*|упал[аио]?|смешиваем|выдерживаем|добавляем|сошлись|планируем|готовим|оставим|готовы|согласуем|заапрувили|апрувнули|согласнули');
  const disclosure = 'публичн[а-я]*|общедоступн[а-я]*|опубликован[а-я]*|опубликовал[аио]?|обнародован[а-я]*|в открытом доступе|на сайте|в каталоге|в открытых источниках|в пресс[ -]релизе|на витрине|для всех';
  const denied = words('(?:не|нет|без|до) (?:(?:бы[лт][а-я]*|будет|стали|еще|пока|для|в|уже) ){0,3}(?:' + disclosure + '|публикации|публики|открытого доступа|открытых источников|сайта)');
  const announced = words(disclosure);
  const rejected = words('не (?:были |был |была |будем |стали )?(?:согласов[а-я]*|утверд[а-я]*|утвержден[а-я]*|одобр[а-я]*|подпис[а-я]*|договорил[а-я]*|решил[а-я]*)');
  return { forms, mistakes, jargon, numerals, units, cues, assertion, denied, announced, rejected };
}

let dictionary: ReturnType<typeof buildDictionary> | undefined;

export function prepare(text: string): { normalized: string; flags: Set<string> } {
  const { forms, mistakes, jargon, numerals, units, cues, assertion, denied, announced, rejected } =
    dictionary ??= buildDictionary();
  const flags = new Set<string>();
  const source = text.replace(/[Ёё]/gu, c => c === 'Ё' ? 'Е' : 'е')
    .replace(/[\u200b\u00ad\ufeff]/gu, '').replace(/\s+/gu, ' ').trim();
  const lower = source.toLowerCase();
  if (/\d|[«“"]\p{Lu}|[\p{Ll},] +\p{Lu}\p{L}{2,}/u.test(source)) flags.add('specific');

  const normalized = source.replace(/[\p{L}]+|[$€₽%]/gu, (word: string, offset: number) => {
    const key = word.toLowerCase();
    const previous = source[offset - 1] ?? '';
    const adjacent = /\d/u.test(previous);
    const numeric = adjacent || /\d $/u.test(source.slice(Math.max(0, offset - 2), offset));
    const short = adjacent && /^(?:кк?|kk?)$/u.test(key);
    const slang = short ? (key.length === 2 ? 'млн' : 'тыс') : jargon.get(key);
    const unit = units.get(key) ?? (slang && units.has(slang) ? slang : undefined);
    if (unit) {
      const prefix = lower.slice(Math.max(0, offset - 45), offset);
      const before = /([а-я]+) $/u.exec(prefix)?.[1];
      const count = numeric || (before && numerals.has(before)) || prefix.endsWith('с половиной ');
      if ((/^штук[аиу]?$/u.test(key) && !/(?:цена|за|стоит|бюджет|итого|платим|скидка) /u.test(prefix)) ||
          (!count && /^(?:зеленых|деревянных|лимон[а-я]*|ярд[а-я]*|мульт[а-я]*)$/u.test(key))) return word;
      if (count || /[$€₽%]/u.test(word) || /^(?:млн|млрд|тыс)$/u.test(unit)) {
        flags.add('amount');
        flags.add('specific');
      }
      if (slang) flags.add('slang');
      return (adjacent ? ' ' : '') + unit + (/\d/u.test(source[offset + word.length] ?? '') ? ' ' : '');
    }
    if (adjacent || previous === '_' || /[\d_]/u.test(source[offset + word.length] ?? '')) return word;
    if (slang) {
      flags.add('slang');
      return slang;
    }
    const form = forms.get(key);
    if (form) return form;
    const correction = mistakes.get(key);
    if (correction) {
      flags.add('typo');
      return correction;
    }
    return word;
  }).replace(/[а-яА-Я]+(?: [а-яА-Я]+){0,3}?(?= (?:тыс|млн|млрд|руб|USD|EUR|%)(?!\p{L}))/gu, phrase => {
    const parts = phrase.split(' ');
    let total = 0;
    while (parts.length) {
      const n = numerals.get(parts.at(-1)!.toLowerCase());
      if (n === undefined || (total && (n <= total || n % 10))) break;
      total += n;
      parts.pop();
    }
    return total ? [...parts, total].join(' ') : phrase;
  });

  const value = normalized.toLowerCase();
  for (const [name, pattern] of Object.entries(cues)) if (pattern.test(value)) flags.add(name);
  if (denied.test(value)) flags.add('secrecy');
  else if (announced.test(value)) flags.add('public');
  if (assertion.test(lower) && !rejected.test(lower) && !flags.has('hypothetical') && !lower.endsWith('?')) {
    flags.add('action');
  }
  return { normalized, flags };
}
