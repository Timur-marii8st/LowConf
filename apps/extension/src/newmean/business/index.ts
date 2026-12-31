// Indicators of a disclosed business fact, not a legal classification.
// Match whole words in either script. Russian stems absorb inflection only.
function words(terms: string): RegExp {
  return new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:${terms})(?![\p{L}\p{N}_])`, 'u');
}

const illustrativeContext = words(
  'учебн[а-я]*|вымышленн[а-я]*|условный пример|пример[аы]?|например|допустим|предположим|шаблон[а-я]*|синтетическ[а-я]*|' +
  'sample|examples?|hypothetical|fictional|tutorial|synthetic|dummy|mock|template|suppose|imagine|what if',
);
const publicContext = words(
  'публичн[а-я]*|общедоступн[а-я]*|опубликован[а-я]*|открыт[а-я]* (?:тендер|источник|данн|отчет|доступ)[а-я]*|пресс-релиз[а-я]*|' +
  'public(?:ly)?|published|press release|annual report',
);
const comparison = words('сравн[а-я]*|против|тогда как|а у нас|в отличие|compared|compare|versus|vs|against|while');
const inquiry = /^(?:что|зачем|почему|како[а-я]+|как|сколько|где|объясни[а-я]*|рассчита[а-я]*|посчита[а-я]*|придумай|составь|подготовь|опиши|what|how|why|which|when|where|explain|calculate|define|create|write|describe|is|are|can|could|would) /u;
const restricted = words(
  'конфиденциальн[а-я]*|коммерческ[а-я]* тайн[а-я]*|не разглашать|не распространять|не пересылать|не для (?:публикации|распространения|разглашения)|' +
  'строго между нами|для внутреннего (?:использования|пользования)|для служебного пользования|только для своих|дсп|секретн[а-я]*|под nda|по nda|в рамках nda|' +
  'confidential|trade secret|proprietary|company secret|do not (?:share|disclose|distribute|publish)|internal (?:use )?only|under (?:an? )?nda|nda(?= *:|$)',
);
// Explicit negation takes precedence over the public keyword it contains.
const nonPublic = words(
  'не ?(?:(?:является|являются|считается|были|была|был|будет) )?(?:публичн|общедоступн|опубликован)[а-я]*|' +
  "non[- ]?public|(?:not|isn’t|isn't|aren’t|aren't) (?:yet )?(?:public(?:ly)?|published)|unpublished|undisclosed",
);
const internal = words(
  'наш(?:а|е|и|его|ему|ей|их|им|ем|у|ими)?|у нас|мы|внутренн[а-я]*|закрыт[а-я]*|неанонсирован[а-я]*|до анонса|' +
  'our|we|internal|unannounced|pre-release|private',
);
const metric = words(
  'выручк[а-я]*|прибыл[а-я]*|доход[а-я]*|оборот[а-я]*|убыт[а-я]*|продаж[а-я]*|бюджет[а-я]*|отток[а-я]*|конверси[а-я]*|прогноз[а-я]*|' +
  'revenue|profits?|earnings|turnover|sales|forecast|budget|churn|conversion|kpi|burn rate|runway',
);
const economics = words(
  'марж[а-я]*|себестоимост[а-я]*|наценк[а-я]*|закупочн[а-я]* цен[а-я]*|рентабельност[а-я]*|' +
  'margins?|unit costs?|cost price|purchase price|cogs|ebitda|mrr|cac|ltv|arpa|arpu',
);
const client = words('для (?:ооо|зао|ао|ип|компании)|клиент[а-я]*|заказчик[а-я]*|контрагент[а-я]*|партнер[а-я]*|поставщик[а-я]*|clients?|customers?|accounts?|partners?|suppliers?');
const deal = words('контракт[а-я]*|сделк[а-я]*|договор[а-я]*|contracts?|deals?|agreements?');
const terms = words(
  'цен[аыяеу]|скидк[а-я]*|ставк[а-я]*|тариф[а-я]*|бонус[а-я]*|отсрочк[а-я]*|услови[а-я]*|комисси[а-я]*|предоплат[а-я]*|' +
  'pric(?:e|es|ing)|discounts?|rebates?|terms|commissions?|prepayment|payment|credit limit|net',
);
const negotiation = words(
  'торг[аеу]?|переговор[а-я]*|уступк[а-я]*|уступим|уступить|не опускаться|не опускаемся|ниже не идем|' +
  'negotiat(?:e|ing|ion|ions)|concessions?|walk[- ]away|bottom line|do not go below|will not go below',
);
const priceBound = words(
  '(?:минимальн|предельн|максимальн|нижн|порогов|резервн)[а-я]* (?:цен|скидк|порог|ставк|границ|сумм)[а-я]*|' +
  'потолок (?:цен[а-я]*|скидк[а-я]*)|ценов[а-я]* (?:порог|потолок)|(?:minimum|maximum|floor|reserve|lowest|ceiling) (?:price|discount|bid|offer)|price (?:floor|ceiling)',
);
const proposal = words(
  'предложим|предложили|предлагаем|предложени[а-я]*|предложить|согласовали|готовы платить|заплатим|запросил[а-я]*|' +
  'offers?|offered|offering|proposal|quoted?|willing to pay|agreed|counteroffer',
);
const contractParameter = words(
  'неустойк[а-я]*|штраф[а-я]*|аванс[а-я]*|пен[ия][а-я]*|платеж[а-я]*|оплат[а-я]*|эксклюзивност[а-я]*|объем постав[а-я]*|' +
  'penalt(?:y|ies)|advance|deposit|exclusivity|minimum order|notice period|termination fee|liquidated damages',
);
const process = words(
  'рецептур[а-я]*|техпроцесс[а-я]*|технологи[а-я]*|техкарт[а-я]*|производственн[а-я]* (?:цикл|параметр|процесс|лини)[а-я]*|' +
  'formulation|manufacturing (?:process|parameters|method)|production (?:line|parameters|process)|process parameters|industrial recipe',
);
const internalMethod = words(
  'внутренн[а-я]* (?:формул|методик|метод|рецепт|алгоритм)[а-я]*|ноу[- ]хау|' +
  'internal (?:formula|method|recipe|algorithm)|in-house (?:formula|method|recipe|algorithm)|know-how',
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
const buy = words('покупаем|приобретаем|выкупаем|buy|buying|купить|покупк[а-я]*');
const tender = words('тендер[а-я]*|аукцион[а-я]*|тендерн[а-я]*|tenders?|bids?|bidding|rfp');
const product = words(
  'роадмап[а-я]*|дорожн[а-я]* карт[а-я]*|релиз[а-я]*|запуск[а-я]*|запустим|выпустим|анонс[а-я]*|кодовое название|' +
  'roadmap|launch(?:es|ing)?|releas(?:e|ing)|rollout|ship(?:ping)?|codename|code name',
);
const planning = words('план|планируем|планируется|планируют|планируемая|намерены|готовим|назначен[а-я]*|намечен[а-я]*|согласовали|предложим|ставим|подаем|переговор[а-я]*|plan|planned|planning|intend|scheduled|target|offer|proposed|negotiating|approved');
const growth = words(
  'план продаж|план выручки|цель по выручке|цель по продажам|план производства|sales target|revenue target|production target|' +
  'откроем|открыть|нанять|наймем|расширить|увеличить|сократить|инвестировать|инвестируем|invest|hire|expand|open|increase|reduce',
);
const operational = words(
  'сотрудник[а-я]*|специалист[а-я]*|филиал[а-я]*|точ[ке][а-я]*|магазин[а-я]*|офис[а-я]*|завод[а-я]*|бюджет[а-я]*|шт|единиц[а-я]*|' +
  'employees|engineers|stores|branches|offices|factories|budget|units|headcount',
);
const accountData = words(
  'клиентск[а-я]* баз[а-я]*|баз[а-я]* клиент[а-я]*|список клиент[а-я]*|ключев[а-я]* клиент[а-я]*|крупнейш[а-я]* клиент[а-я]*|' +
  'client (?:list|base|roster)|customer (?:list|base|database)|(?:key|largest|top) (?:client|customer)',
);

// A year or quarter alone is not a disclosed financial figure.
const amount = /(?<![\p{L}\p{N}])(?!(?:19|20)\d{2}(?!\d))\d/u;
const money = /(?:[$€₽£¥]|\b(?:usd|eur|rub)) *\d|\d *(?:[%$€₽£¥]|млн|млрд|тыс|руб|usd|eur|rub|million|billion|тысяч|миллион|миллиард)/u;
const assigned = /(?:[:=–—]| - | is | are | named | called | состав[а-я]+ | будет | станет ) *[«"'“[(]*[\p{L}\p{N}$€₽£¥]/u;
const action = words('покупаем|приобретаем|поглощаем|выкупаем|запускаем|запустим|выпустим|активируем|acquiring|buying|launching|releasing|will (?:launch|release|acquire|ship)');
const date = words('q[1-4]|[1-4] квартал[а-я]*|январ[а-я]*|феврал[а-я]*|март[а-я]*|апрел[а-я]*|ма[ейя]|ию[нл][а-я]*|август[а-я]*|сентябр[а-я]*|октябр[а-я]*|ноябр[а-я]*|декабр[а-я]*|january|february|march|april|may|june|july|august|september|october|november|december|tomorrow|завтра');

function hasFact(s: string, marked: boolean, question: boolean): boolean {
  if (illustrativeContext.test(s)) return false;
  const secret = marked || restricted.test(s) || nonPublic.test(s);
  const local = secret || internal.test(s);
  const quantified = money.test(s);
  const value = quantified || amount.test(s);
  const hasTerms = terms.test(s) || (rate.test(s) && !network.test(s));
  const field = assigned.test(s);
  const planned = planning.test(s);

  // A request for advice may itself disclose a current figure. Require
  // ownership, a specific metric and a unit, not just numbers in a question.
  if (!secret && publicContext.test(s) && !(local && comparison.test(s))) return false;
  if (question || inquiry.test(s)) {
    return quantified && local && (
      economics.test(s) || metric.test(s) || /\barr\b/u.test(s) || (secret && hasTerms)
    );
  }
  if (secret && (value || action.test(s) || (field && !definition.test(s)))) return true;
  if (technical.test(s) || /margin(?:-| *: *[0-9.]+(?:px|rem|em|vh|vw))/u.test(s)) return false;
  if (value && /\barr\b/u.test(s) && (quantified || local)) return true;
  if (value && (economics.test(s) || (local && metric.test(s)))) return true;
  if (value && hasTerms && (client.test(s) || deal.test(s) || custom.test(s))) return true;
  if (quantified && (
    priceBound.test(s) || negotiation.test(s) ||
    (client.test(s) && proposal.test(s)) ||
    (deal.test(s) && (local || client.test(s) || planned))
  )) return true;
  if (value && deal.test(s) && contractParameter.test(s)) return true;
  if (internalMethod.test(s) && (value || (field && !definition.test(s)))) return true;
  if (value && process.test(s) && (local || processValue.test(s))) return true;
  if (quantified && planned && metric.test(s)) return true;
  if (value && (local || planned) && growth.test(s) && (quantified || operational.test(s))) return true;
  if (planned && (deal.test(s) || acquisition.test(s)) && (date.test(s) || /[«“"][\p{L}\p{N}]/u.test(s))) return true;
  if (accountData.test(s) && (field || value)) return true;
  if (buy.test(s) && target.test(s) && (local || planned || quantified || action.test(s))) return true;
  if (acquisition.test(s) && !buy.test(s) && (quantified || field || action.test(s) || (planned && (target.test(s) || value)))) return true;
  if (tender.test(s) && value && (quantified || local || planned || hasTerms)) return true;
  return product.test(s) && (local || planned || action.test(s)) && (field || date.test(s) || value);
}

// Keep decimal points and internal punctuation intact. Offsets always refer
// to the original string, even when case folding changes its UTF-16 length.
export function detectBusiness(text: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let from = 0;
  let marked = false;
  let illustrative = false;
  for (const boundary of text.matchAll(/[;!?。\r\n\u2028\u2029]|\.(?=\s|$)|$/gu)) {
    const to = boundary.index;
    const raw = text.slice(from, to);
    from = to + boundary[0].length;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const s = trimmed.toLowerCase().replaceAll('ё', 'е').replace(/\s+/gu, ' ');
    if (!illustrative && hasFact(s, marked, boundary[0] === '?')) {
      const start = to - raw.trimStart().length;
      spans.push({ start, end: start + trimmed.length });
      if (spans.length === 257) break;
    }
    // A standalone label may have no colon. Carry it across a line break
    // only once, without reclassifying the following paragraph.
    const heading = s.endsWith(':') || s.endsWith(']') ||
      (/[\r\n\u2028\u2029]/u.test(boundary[0]) && s.length <= 64 && !amount.test(s) && !assigned.test(s));
    marked = heading && (restricted.test(s) || nonPublic.test(s));
    illustrative = heading && (illustrativeContext.test(s) || (!marked && publicContext.test(s)));
  }
  return spans;
}
