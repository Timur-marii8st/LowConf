// Indicators of a disclosed business fact, not a legal classification.
// Match whole words in either script. Russian stems absorb inflection only.
function words(terms: string): RegExp {
  return new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:${terms})(?![\p{L}\p{N}_])`, 'u');
}

const illustrativeContext = words(
  'учебн[а-я]*|вымышленн[а-я]*|условный пример|пример[аы]?|демонстрационн[а-я]*|гипотетическ[а-я]*|например|допустим|предположим|шаблон[а-я]*|синтетическ[а-я]*|' +
  'sample|examples?|hypothetical|fictional|tutorial|demo|illustrative|synthetic|dummy|mock|template|suppose|imagine|what if',
);
const publicContext = words(
  'публичн[а-я]*|общедоступн[а-я]*|опубликован[а-я]*|открыт[а-я]* (?:тендер|источник|данн|отчет|доступ|конкурс|аукцион)[а-я]*|пресс-релиз[а-я]*|' +
  'public(?:ly)?|published|press release|annual report|open tender|open auction|public domain',
);
const comparison = words('сравн[а-я]*|против|тогда как|а у нас|в отличие|compared|compare|versus|vs|against|while');
const inquiry = /^(?:что|зачем|почему|како[а-я]+|как|сколько|где|объясни[а-я]*|рассчита[а-я]*|посчита[а-я]*|придумай|составь|подготовь|опиши|what|how|why|which|when|where|explain|calculate|define|create|write|describe|is|are|can|could|would) /u;
const restricted = words(
  'конфиденциальн[а-я]*|коммерческ[а-я]* тайн[а-я]*|не разглашать|не распространять|не пересылать|не для (?:публикации|печати|прессы|распространения|разглашения|передачи|внешн[а-я]*|посторонних)|' +
  'между нами|не (?:публикуй|рассылай|пересылай|публиковать|показывать|выносить|делись|разглашай)|только для команды|эмбарго до|под эмбарго|' +
  'для внутреннего (?:использования|пользования)|для служебного пользования|только для своих|дсп|секретн[а-я]*|(?:под|по|в рамках) (?:nda|нда|соглашени[а-я]* о неразглашении)|защищен[а-я]* nda|' +
  'between us|under embargo|embargoed|embargo until|not for (?:release|distribution|disclosure|circulation|publication|external use|sharing)|off the record|' +
  'confidential|trade secret|proprietary|company secret|(?:do not|don[’\']t) (?:share|disclose|distribute|publish|forward|circulate)|' +
  'internal[- ](?:use[- ])?only|(?:under|covered by|subject to) (?:an? )?(?:mutual )?(?:nda|non[- ]?disclosure agreement)|nda[- ](?:protected|only|covered|bound)|nda(?= *:|$)',
);
// Explicit negation takes precedence over the public keyword it contains.
const nonPublic = words(
  'еще не раскрыт[а-я]*|не раскрыва[а-я]*|не обнародован[а-я]*|пока не анонсирован[а-я]*|' +
  'не ?(?:(?:является|являются|считается|были|была|был|будет) )?(?:публичн|общедоступн|опубликован)[а-я]*|' +
  "non[- ]?public|(?:not|isn’t|isn't|aren’t|aren't) (?:yet )?(?:public(?:ly)?|published)|unpublished|undisclosed",
);
const internal = words(
  'наш(?:а|е|и|его|ему|ей|их|им|ем|у|ими)?|у нас|мы|внутренн[а-я]*|закрыт[а-я]*|неанонсирован[а-я]*|до анонса|до публикации|внутри компании|внутри команды|' +
  'our|we|internal|unannounced|pre-release|private',
);
const metric = words(
  'выручк[а-я]*|прибыл[а-я]*|доход[а-я]*|оборот[а-я]*|убыт[а-я]*|продаж[а-я]*|бюджет[а-я]*|отток[а-я]*|конверси[а-я]*|прогноз[а-я]*|' +
  'денежн[а-я]* поток[а-я]*|остаток на счете|кассов[а-я]* разрыв[а-я]*|расход[а-я]*|затрат[а-я]*|численност[а-я]*|активн[а-я]* пользовател[а-я]*|средн[а-я]* чек[а-я]*|фот|' +
  'cash flow|cash balance|loss(?:es)?|expenses|payroll|headcount|active users|retention|bookings|gmv|nrr|dau|mau|opex|capex|revenue|profits?|earnings|turnover|sales|forecast|budget|churn|conversion|kpi|burn rate|runway',
);
const economics = words(
  'марж[а-я]*|себестоимост[а-я]*|наценк[а-я]*|закупочн[а-я]* (?:цен|стоимост)[а-я]*|стоимост[а-я]* привлечения|юнит[- ]экономик[а-я]*|рентабельност[а-я]*|' +
  'margins?|unit costs?|cost price|procurement price|purchase price|transfer price|cogs|ebitda|mrr|cac|ltv|arpa|arpu',
);
const client = words('для (?:ооо|зао|ао|ип|компании)|клиент[а-я]*|заказчик[а-я]*|контрагент[а-я]*|дилер[а-я]*|дистрибьютор[а-я]*|подрядчик[а-я]*|партнер[а-я]*|поставщик[а-я]*|clients?|customers?|accounts?|partners?|suppliers?|vendors?|dealers?|distributors?');
const deal = words('контракт[а-я]*|сделк[а-я]*|договор[а-я]*|contracts?|deals?|agreements?');
const terms = words(
  'цен[аыяеу]|стоимост[а-я]*|дисконт[а-я]*|вознаграждени[а-я]*|скидк[а-я]*|ставк[а-я]*|тариф[а-я]*|бонус[а-я]*|отсрочк[а-я]*|услови[а-я]*|комисси[а-я]*|предоплат[а-я]*|' +
  'pric(?:e|es|ing)|discounts?|rebates?|terms|commissions?|prepayment|payment|credit limit|net',
);
const negotiation = words(
  'торг(?:ах|и|е|а|у)?|переговор[а-я]*|уступк[а-я]*|уступим|уступить|не опускаться|не опускаемся|нижн[а-я]* предел[а-я]*|не идем ниже|ниже не идем|готовы снизить|можем уступить|не превышать цену|' +
  'negotiat(?:e|ing|ion|ions)|concessions?|walk[- ]away|bottom line|do not go below|will not go below',
);
const priceBound = words(
  '(?:минимальн|предельн|максимальн|нижн|порогов|резервн)[а-я]* (?:цен|скидк|порог|ставк|границ|сумм)[а-я]*|' +
  'потолок (?:цен[а-я]*|скидк[а-я]*)|ценов[а-я]* (?:порог|потолок)|(?:minimum|maximum|floor|reserve|lowest|ceiling|fallback|target|final) (?:price|discount|bid|offer)|price (?:floor|ceiling)',
);
const proposal = words(
  'предложим|предложили|предлагаем|предложени[а-я]*|предложить|согласовали|договорились|утвердили|даем|дали|готовы платить|заплатим|запросил[а-я]*|' +
  'offers?|offered|offering|proposal|quoted?|willing to pay|agreed|counteroffer',
);
const contractParameter = words(
  'неустойк[а-я]*|штраф[а-я]*|аванс[а-я]*|пен[ия][а-я]*|платеж[а-я]*|оплат[а-я]*|эксклюзивност[а-я]*|объем постав[а-я]*|' +
  'penalt(?:y|ies)|advance|deposit|exclusivity|minimum order|notice period|termination fee|liquidated damages',
);
const process = words(
  'рецептур[а-я]*|техпроцесс[а-я]*|режим[а-я]* (?:обжига|закалки|отверждения|сушки)|температур[а-я]* (?:обжига|плавки|закалки)|технологи[а-я]*|техкарт[а-я]*|производственн[а-я]* (?:цикл|параметр|процесс|лини)[а-я]*|' +
  'formulation|(?:curing|annealing|sintering|firing) (?:temperature|time)|manufacturing (?:process|parameters|method)|production (?:line|parameters|process)|process parameters|industrial recipe',
);
const internalMethod = words(
  '(?:фирменн|собственн|внутренн)[а-я]* (?:формул|методик|метод|рецепт|алгоритм)[а-я]*|ноу[- ]хау|' +
  'internal (?:formula|method|recipe|algorithm)|in-house (?:formula|method|recipe|algorithm)|know[- ]how',
);
const processValue = /\d *(?:°|%|мпа|атм|бар|минут|час|кг|мг|градус|rpm|bar|mpa|minutes?|hours?|degrees?)|\d *: *\d/u;
const rate = words('rates?|лимит[а-я]*');
const network = words('http[s]?|api|запрос[а-я]*|requests?|rps|rpm|rate[- ]limit(?:ing|s)?');
const custom = words('индивидуальн[а-я]*|персональн[а-я]*|специальн[а-я]*|эксклюзивн[а-я]*|согласован[а-я]*|custom|bespoke|negotiated|exclusive|special|agreed|preferential');
const technical = words('css|px|release notes|changelog|история изменений|примечания к выпуску');
const definition = words('это|означает|определение|means|is a|is an|refers to');
const acquisition = words('поглощени[а-я]*|слияни[а-я]*|выкуп[а-я]*|покупаем|приобретаем|поглощаем|выкупаем|купить долю|m&a|merger|acquisition|takeover|acquir(?:e|ing)|buyout');
const target = words(
  'компани[а-я]*|бизнес[а-я]*|конкурент[а-я]*|дол[юия]|акци[а-я]*|стартап[а-я]*|актив[а-я]*|пакет|ооо|зао|ао|' +
  'shares?|assets?|company|competitor|stake|startup|equity',
);
const buy = words('покупаем|приобретаем|выкупаем|buy|buying|купить|покупк[а-я]*|приобретени[а-я]*');
const tender = words('тендер[а-я]*|аукцион[а-я]*|заявк[а-я]* на конкурс|конкурсн[а-я]* (?:заявк|предложени)[а-я]*|госзакупк[а-я]*|торгах|tenders?|bids?|bidding|rfp|rfq');
const product = words(
  'роадмап[а-я]*|дорожн[а-я]* карт[а-я]*|релиз[а-я]*|запуск[а-я]*|запустим|выпустим|анонс[а-я]*|кодовое (?:название|имя)|выход на рынок|выводим на рынок|' +
  'roadmap|launch(?:es|ing)?|releas(?:e|ing)|rollout|ship(?:ping)?|codename[ds]?|code name|entering the [a-z]+ market',
);
const planning = words('план|планируем|планируется|планируют|планируемая|решили|утвердили|намерены|готовим|назначен[а-я]*|намечен[а-я]*|согласовали|предложим|ставим|подаем|переговор[а-я]*|plan|planned|planning|intend|scheduled|target|offer|proposed|negotiating|approved');
const growth = words(
  'план продаж|план выручки|цель по выручке|цель по продажам|план производства|sales target|revenue target|production target|' +
  'откроем|открыть|открываем|закрываем|закроем|нанять|наймем|нанимаем|сокращаем|уволим|расширить|увеличить|сократить|инвестировать|инвестируем|invest|hir(?:e|ing)|lay(?:ing)? off|expand|open(?:ing)?|clos(?:e|ing)|increase|reduce',
);
const operational = words(
  'сотрудник[а-я]*|специалист[а-я]*|филиал[а-я]*|точ[ке][а-я]*|магазин[а-я]*|офис[а-я]*|завод[а-я]*|бюджет[а-я]*|шт|единиц[а-я]*|' +
  'employees?|people|engineers?|stores?|branches|offices?|plants?|factories|budget|units|headcount',
);
const accountData = words(
  'клиентск[а-я]* баз[а-я]*|баз[а-я]* клиент[а-я]*|список клиент[а-я]*|ключев[а-я]* клиент[а-я]*|крупнейш[а-я]* клиент[а-я]*|' +
  'client (?:list|base|roster)|customer (?:list|base|database)|(?:key|largest|top) (?:client|customer)',
);

// A year or quarter alone is not a disclosed financial figure.
const amount = /(?<![\p{L}\p{N}])(?!(?:19|20)\d{2}(?!\d))\d/u;
const money = /(?:[$€₽£¥]|\b(?:usd|eur|rub)) *\d|\d *(?:[%$€₽£¥]|млн|млрд|тыс|руб|usd|eur|rub|million|billion|тысяч|миллион|миллиард|percent|процент|[mk](?![a-z]))/u;
const assigned = /(?:[:=–—]| - | is | are | named | called | состав[а-я]+ | будет | станет ) *[«"'“[(]*[\p{L}\p{N}$€₽£¥]/u;
const action = words('покупаем|приобретаем|поглощаем|выкупаем|запускаем|запустим|выпустим|активируем|выводим на рынок|выйдем на рынок|entering the market|acquiring|buying|launching|releasing|will (?:launch|release|acquire|ship)');
const date = words('q[1-4]|[1-4] квартал[а-я]*|январ[а-я]*|феврал[а-я]*|март[а-я]*|апрел[а-я]*|ма[ейя]|ию[нл][а-я]*|август[а-я]*|сентябр[а-я]*|октябр[а-я]*|ноябр[а-я]*|декабр[а-я]*|january|february|march|april|may|june|july|august|september|october|november|december|tomorrow|завтра');

const company = words('ооо|зао|ао|пао|ип|llc|ltd|inc|corp|gmbh|plc');
const quotedName = /[«“"]\p{Lu}/u;
const namedClient = /(?<!\p{L})(?:[Дд]ля|клиенту|поставщику|партн[её]ру|[Qq]uoted|to|[Ff]or) +\p{Lu}\p{L}{2,}/u;
const namedTarget = /(?:acquire|acquiring|merger with|takeover of|поглощение|слияние с) +\p{Lu}/u;
const metricPeriod = words('квартал[а-я]*|за (?:месяц|год|неделю)|quarter|quarterly|monthly|ytd|yoy');
const unitPrice = words('per (?:seat|user|unit|month|hour)|за (?:место|единицу|штуку)|в час');
const bidTerms = words('тендерн[а-я]* (?:заявк|предложени)[а-я]*|заявк[а-я]* на тендер|цен[а-я]* заявки|bid (?:price|amount)|submit(?:ting|ted)? a bid');
const agreement = words('согласовали|утвердили|договорились|agreed|negotiated');
const constrained = words('ниже|не больше|не выше|не менее|не более|предел|потолок|лимит|walk[- ]away|bottom line|ceiling|floor|below|at most');
const method = words('алгоритм[а-я]*|модел[а-я]* скоринга|формул[а-я]*|рецепт[а-я]*|algorithm|formula|recipe|scoring model|ranking model');
const composition = words(
  'использу[а-я]*|состоит|содержит|учитыва[а-я]*|смешива[а-я]*|добавля[а-я]*|выдержива[а-я]*|основан[а-я]* на|' +
  'uses|we use|weights?|consists of|contains?|includes?|based on|mix|add|combine',
);
const change = words('меняем|переносим|переходим|заменяем|отказываемся|закрываем|сворачиваем|выбрали|switching|moving|replacing|selected|chose|dropping|closing');
const restrictedNda = words('nda|нда|соглашени[а-я]* о неразглашении');
const embargoHeading = /^(?:под эмбарго до|эмбарго до|(?:under )?embargo(?:ed)? until) [\p{L}\d./ -]{1,28}:?$/u;
const internalHeading = words('внутренн[а-я]*|закрыт[а-я]*|internal|private');
const ordinaryForecast = words('погод[а-я]*|weather|temperature forecast');
const instruction = /(?:^|[:–—] )(?:please |пожалуйста,? )?(?:не разглашать|не распространять|не пересылать|do not (?:disclose|share|distribute|forward))(?: (?:the )?[\p{L}]+)?$/u;
const explanatory = /(?:^|[:–—] )(?:что такое|как оформить|what is|how to|definition of) /u;
const numericField = /(?:[:=–—]| - | is | was | of | at | from | с | до | составляет ) *[+-]?\d/u;

type Context = 'restricted' | 'internal' | 'example' | undefined;

function hasFact(s: string, original: string, context: Context, question: boolean): boolean {
  if (context === 'example' || illustrativeContext.test(s)) return false;
  if (embargoHeading.test(s)) return false;
  const field = assigned.test(s);
  const secret = context === 'restricted' || restricted.test(s) || nonPublic.test(s) ||
    (restrictedNda.test(s) && field && !definition.test(s));
  const local = secret || context === 'internal' || internal.test(s);
  if (!secret && publicContext.test(s) && !(local && comparison.test(s))) return false;
  const quantified = money.test(s);
  const value = quantified || amount.test(s);
  const isMetric = value && metric.test(s) && !ordinaryForecast.test(s);
  const hasTerms = terms.test(s) || (rate.test(s) && !network.test(s));
  const planned = planning.test(s);
  const specific = company.test(s) || quotedName.test(original) || namedClient.test(original);
  const counterparty = client.test(s) || deal.test(s) || specific;
  const figure = value && (quantified || numericField.test(s) || /\d{3}/u.test(s));

  // Questions can quote real terms. Avoid counting a requested number of
  // examples, a reporting period or a generic calculation as the disclosure.
  if (question || inquiry.test(s) || explanatory.test(s)) {
    if (secret && /[:=–—] ./u.test(s) && (change.test(s) || action.test(s) || specific)) return true;
    if (!figure) return false;
    if ((local || specific) && (economics.test(s) || isMetric || /\barr\b/u.test(s))) return true;
    if (hasTerms && (secret || (counterparty && (local || specific || custom.test(s))))) return true;
    return (local || specific) && (tender.test(s) || priceBound.test(s) || negotiation.test(s));
  }
  if (secret && (value || action.test(s) || change.test(s) || composition.test(s) || (field && !definition.test(s) && !instruction.test(s)))) return true;
  if (technical.test(s) || /margin(?:-| *: *[0-9.]+(?:px|rem|em|vh|vw))/u.test(s)) return false;
  if (value && /\barr\b/u.test(s) && (quantified || local)) return true;
  if (value && economics.test(s)) return true;
  if (isMetric && (local || (figure && (specific || planned || metricPeriod.test(s) || date.test(s))))) return true;
  if (value && hasTerms && (counterparty || custom.test(s) || (local && proposal.test(s)))) return true;
  if (figure && (
    priceBound.test(s) ||
    (negotiation.test(s) && (quantified || constrained.test(s) || hasTerms)) ||
    (proposal.test(s) && (client.test(s) || specific || unitPrice.test(s))) ||
    (deal.test(s) && (local || client.test(s) || planned))
  )) return true;
  if (contractParameter.test(s) && ((value && deal.test(s)) || (counterparty && agreement.test(s)))) return true;
  if (internalMethod.test(s) && (value || composition.test(s) || (field && !definition.test(s)))) return true;
  if (local && (method.test(s) || process.test(s)) && (composition.test(s) || (field && !definition.test(s)))) return true;
  if (value && process.test(s) && (local || processValue.test(s))) return true;
  if ((local || planned) && growth.test(s) && (quantified || (operational.test(s) && (value || field || date.test(s))))) return true;
  if (planned && (deal.test(s) || acquisition.test(s)) && (date.test(s) || specific || namedTarget.test(original))) return true;
  if (accountData.test(s) && (field || value || specific)) return true;
  if (buy.test(s) && target.test(s) && (local || planned || quantified || action.test(s))) return true;
  if (acquisition.test(s) && !buy.test(s) && (quantified || field || action.test(s) || (planned && (target.test(s) || value)))) return true;
  if (tender.test(s) && ((value && (quantified || local || planned || hasTerms || (figure && bidTerms.test(s)))) || (local && field))) return true;
  return product.test(s) && (local || planned || action.test(s)) && (field || date.test(s) || value || specific);
}

// Keep decimal points and internal punctuation intact. Offsets always refer
// to the original string, even when case folding changes its UTF-16 length.
export function detectBusiness(text: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let from = 0;
  let context: Context;
  for (const boundary of text.matchAll(/[;!?。\r\n\u2028\u2029]|\.(?=\s|$)|$/gu)) {
    const to = boundary.index;
    const raw = text.slice(from, to);
    from = to + boundary[0].length;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const s = trimmed.toLowerCase().replaceAll('ё', 'е').replace(/\s+/gu, ' ');
    if (hasFact(s, trimmed, context, boundary[0] === '?')) {
      const start = to - raw.trimStart().length;
      spans.push({ start, end: start + trimmed.length });
      if (spans.length === 257) break;
    }
    // A standalone label may have no colon. Carry it across a line break
    // only once, without reclassifying the following paragraph.
    const heading = s.endsWith(':') || s.endsWith(']') || embargoHeading.test(s) ||
      (/[\r\n\u2028\u2029]/u.test(boundary[0]) && s.length <= 64 && !amount.test(s) && !assigned.test(s));
    context = undefined;
    if (heading) {
      if (illustrativeContext.test(s)) context = 'example';
      else if (restricted.test(s) || nonPublic.test(s) || restrictedNda.test(s)) context = 'restricted';
      else if (publicContext.test(s)) context = 'example';
      else if (internalHeading.test(s)) context = 'internal';
    }
  }
  return spans;
}
