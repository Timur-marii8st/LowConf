// Shared by the offline trainer and extension. The router is deliberately broader
// than the affirmative business rules. Matching an indicator never issues a warning.
function terms(pattern: string) {
  return new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:${pattern})(?![\p{L}\p{N}_])`, 'u');
}

const cues = {
  restricted: terms(
    'конфиденц[а-я]*|секрет[а-я]*|тайн[а-я]*|закрыты[йе]|закрыт[а-я]* (?:план|проект|данн|сведени|список|документ|торг)[а-я]*|служебн[а-я]*|внутренн[а-я]*|эмбарго|между нами|неофициальн[а-я]*|без публикации|в тайне|не выноси|не показывай|до оглашения|до объявления|втихую|под грифом|' +
    'не (?:для|разглаш[а-я]*|показыв[а-я]*|раскрыв[а-я]*|публику[а-я]*|вынос[а-я]*|рассыла[а-я]*|сообща[а-я]*|говори[а-я]*|объявля[а-я]*|афиширу[а-я]*|зна[а-я]*)|' +
    'до (?:анонса|релиза|публикации|подписания)|непубличн[а-я]*|неанонсирован[а-я]*|неопубликован[а-я]*|без огласки|' +
    "nda|нда|private|internal|confidential|undisclosed|embargo(?:ed)?|nonpublic|unpublished|secret[s]?|proprietary|unannounced|unreleased|between us|in confidence|keep it quiet|keep (?:this|that) to yourself|not shared|off the record|under wraps|quietly|not (?:yet |for |public)[a-z]*|before (?:launch|release)|(?:do not|don.t) (?:tell|disclose|publish|share|announce|forward)",
  ),
  ownership: terms('мы|наш(?:а|е|и|его|ему|ей|их|им|ем|у|ими)?|нас|нам|наши|у себя|только для|we|ours?|us|in.house|team only'),
  agreement: terms(
    'решили|соглас[а-я]*|договорил[а-я]*|подписал[а-я]*|утверд[а-я]*|одобр[а-я]*|выбра[а-я]*|предлож[а-я]*|переход[а-я]*|обеща[а-я]*|планиру[а-я]*|готовим|оставляем|платим|снизим|отдаем|берем|берут|получит[а-я]*|получил[а-я]*|даем|выходим|назнач[а-я]*|выиграл[а-я]*|взяли|поставим|подаем|пойдем|опускаемся|отступим|сошлись|отклонили|предлага[а-я]*|уступим|остановились|оставим|обойдем|продаем|покупаем|выходим|переносим|вложим|выделил[а-я]*|потерял[а-я]*|выводим|назначили|' +
    'agreed|signed|decided|approved|finalized|accepted|committed|propos[a-z]*|selected|offer[a-z]*|chose[n]?|promised|renewed|negotiat[a-z]*|switching|planning|confirmed|secured|locked|scheduled|committing|settled|rejected|signed off|willing|acquiring|pulling out|won|dropping|picked|selected|investing|budgeted|concede|winning',
  ),
  counterparty: terms(
    'клиент[а-я]*|заказчик[а-я]*|поставщи[а-я]*|подрядчик[а-я]*|покупател[а-я]*|дистрибьютор[а-я]*|партнер[а-я]*|конкурент[а-я]*|контрагент[а-я]*|дилер[а-я]*|инвестор[а-я]*|акционер[а-я]*|совет директоров|ооо|зао|пао|' +
    'clients?|customers?|accounts?|partners?|competitors?|dealers?|vendors?|suppliers?|buyers?|distributors?|resellers?|investors?|directors?|board|inc|llc|ltd',
  ),
  trade: terms(
    'торг[а-я]*|переговор[а-я]*|тендер[а-я]*|конкурс[а-я]*|аукцион[а-я]*|заявк[а-я]*|контракт[а-я]*|договор[а-я]*|сделк[а-я]*|поставк[а-я]*|закуп[а-я]*|лот[а-я]*|цен[а-я]*|скид[а-я]*|бонус[а-я]*|отсрочк[а-я]*|тариф[а-я]*|услови[а-я]*|уступ[а-я]*|комисси[а-я]*|ставк[а-я]*|прайс[а-я]*|предоплат[а-я]*|взят[а-я]*|' +
    'bids?|bidding|tenders?|rfp|deals?|contracts?|agreements?|quot[a-z]*|pric[a-z]*|discounts?|rebates?|commissions?|bonuses|bonus|purchase|terms|invoices?|procurement|concessions?|rates?|payment',
  ),
  finance: terms(
    'расход[а-я]*|бюджет[а-я]*|доход[а-я]*|выручк[а-я]*|марж[а-я]*|рентабельност[а-я]*|себестоимост[а-я]*|прибыл[а-я]*|ликвидност[а-я]*|наценк[а-я]*|дол[яиюей]+|продаж[а-я]*|убыт[а-я]*|прогноз[а-я]*|привлеч[а-я]*|раунд[а-я]*|отток[а-я]*|конверси[а-я]*|оборот[а-я]*|фонд[а-я]*|финанс[а-я]*|кассов[а-я]*|' +
    'costs?|revenue|margin[s]?|profit[a-z]*|losses|expense[s]?|sales|forecasts?|budget[s]?|funding|valuation|burn|runway|round|stake|equity|cash|churn|conversion|arr|mrr|cac|ltv|ebitda|kpi',
  ),
  strategy: terms(
    'поглощ[а-я]*|слияни[а-я]*|покупа[а-я]*|приобр[а-я]*|выкуп[а-я]*|сокра[а-я]*|увол[а-я]*|найм[а-я]*|филиал[а-я]*|завод[а-я]*|склад[а-я]*|запуск[а-я]*|запуст[а-я]*|выпуст[а-я]*|откро[а-я]*|закрыва[а-я]*|анонс[а-я]*|проект[а-я]*|кодово[а-я]*|релиз[а-я]*|патент[а-я]*|дорожная карта|' +
    'acqui[a-z]*|merg[a-z]*|takeover|buying|buyout|cuts?|layoffs?|headcount|hiring|factory|warehouse|product|launch[a-z]*|release[s]?|rollout|announce[a-z]*|strategy|roadmap|project|code[ -]?name|patent[s]?',
  ),
  method: terms(
    'рецепт[а-я]*|состав(?:а|ом|е|ы)?|смес[а-я]*|технологи[а-я]*|процесс[а-я]*|сплав[а-я]*|катализатор[а-я]*|техкарт[а-я]*|ингредиент[а-я]*|производств[а-я]*|алгоритм[а-я]*|коэффициент[а-я]*|формул[а-я]*|скоринг[а-я]*|ноу.хау|добавля[а-я]*|держим|смешива[а-я]*|порог[а-я]*|модел[а-я]*|' +
    'formul[a-z]*|recip[e]s?|blend[a-z]*|coating|catalyst|additive|mixture|process|compound|production|manufactur[a-z]*|yield|algorithm|scor[a-z]*|model[s]?|threshold|weight[s]?|ingredients?|mix[a-z]*',
  ),
  bound: terms(
    'ниж[а-я]*|выш[а-я]*|миним[а-я]*|максим[а-я]*|предел[а-я]*|потолок|лимит[а-я]*|дороже|дешевле|не более|не меньше|не больше|крайн[а-я]*|планк[а-я]*|резерв[а-я]*|' +
    'minimum|maximum|floor|cap|ceiling|bottom line|up to|no more|no less|below|above|at least|at most|limit[s]?|lowest|highest|walk.away|reserve',
  ),
  published: terms(
    'публичн[а-я]*|официальн[а-я]*|опубликован[а-я]*|общедоступн[а-я]*|открыт[а-я]*|сайте|каталог[а-я]*|пресс.релиз[а-я]*|реклам[а-я]*|всем|витрин[а-я]*|нашей странице|акци[яию]|опубликовал[а-я]*|публикаци[а-я]*|годов[а-я]* отчет[а-я]*|новост[а-я]*|' +
    'public[а-яa-z]*|published|official|catalog[a-z]*|press release|annual report|website|advertised|open source|in the news|disclosed|listed',
  ),
  hypothetical: terms(
    'пример[а-я]*|например|допустим|предполож[а-я]*|условн[а-я]*|вымышлен[а-я]*|тестов[а-я]*|учеб[а-я]*|образец|гипотетич[а-я]*|шаблон[а-я]*|демонстрац[а-я]*|тренировочн[а-я]*|задач[а-я]*|придумай|' +
    'example[s]?|sample|demo|imagine|hypothetical|fictional|template[s]?|mock|suppose|what if|placeholder|practice|exercise|training|tutorial|illustrat[a-z]*',
  ),
  inquiry: /^(?:что|как|како[а-я]+|почему|объясни[а-я]*|покажи|рассчитай|зачем|когда|где|сколько|какие|what|how|why|explain|where|when|define|calculate|which|give me) /u,
  coordination: terms(
    'встреч[а-я]*|совещани[а-я]*|созвон[а-я]*|расписани[а-я]*|календар[а-я]*|напомни[а-я]*|напоминани[а-я]*|звон[а-я]*|пригла[а-я]*|подключени[а-я]*|распечат[а-я]*|конференци[а-я]*|повестк[а-я]*|семинар[а-я]*|дедлайн[а-я]*|мероприяти[а-я]*|комнат[а-я]*|титульн[а-я]*|' +
    'meetings?|remind[a-z]*|calendar|agenda|calls?|invite[a-z]*|appointment[s]?|conference|print[a-z]*|speakers?|workshop|seminar|attend[a-z]*|slides?|formatting|deadline[s]?',
  ),
  everyday: terms(
    'погод[а-я]*|отпуск[а-я]*|дома|ужин[а-я]*|обед[а-я]*|гост[а-я]*|семь[а-я]*|билет[а-я]*|театр[а-я]*|книг[а-я]*|экзамен[а-я]*|монитор[а-я]*|поездк[а-я]*|духовк[а-я]*|магазине|магазинах|купоны?|' +
    'book[s]?|exam[s]?|holiday[s]?|vacation|trip[s]?|grocery|coupons?|dinner|family|match|tickets?|weather|oven|restaurant|dentist',
  ),
  strategyDetail: terms(
    'подразделени[а-я]*|площадк[а-я]*|уведомлен[а-я]*|филиал[а-я]*|разработк[а-я]*|партия|отгруз[а-я]*|выводим|выход[а-я]* на рынок|покупк[а-я]*|выпуск[а-я]*|лицензи[а-я]*|финансировани[а-я]*|прототип[а-я]*|продукт[а-я]*|баз[а-я]* клиент[а-я]*|клиентск[а-я]* баз[а-я]*|список клиент[а-я]*|продлени[а-я]*|конкурент[а-я]*|победител[а-я]*|' +
    'division|subsidiary|business unit|bidder[s]?|shortlist[a-z]*|prototype[s]?|fundrais[a-z]*|customer list|client list|renewal|shipment[s]?|rival[s]?|winner[s]?|supplier[s]?|competitor[s]?',
  ),
  confidentialTerms: terms(
    'наличн[а-я]*|закупочн[а-я]*|эксклюзив[а-я]*|торгу[а-я]*|наценк[а-я]*|себестоимост[а-я]*|безубыточност[а-я]*|резервн[а-я]*|логистик[а-я]*|маржинальн[а-я]*|оптов[а-я]*|демпинг[а-я]*|откат[а-я]*|платеж[а-я]*|плат[яи][а-я]*|лимит[а-я]*|ставк[а-я]*|потолок|бенефициар[а-я]*|' +
    'wholesale|break.even|buyout|exclusive|exclusivity|ceiling|underbid|undercut|reserve|walk.away|margins?|runway|cost of goods|bottom line|backchannel',
  ),
  technical: terms('javascript|css|html|python|sql|http|json|node|npm|api|github|router|port[s]?|request[s]?|test[s]?|file[s]?|library|build[s]?|certificate[s]?|коде|тест[а-я]*|порт[а-я]*|файл[а-я]*|сертификат[а-я]*|библиотек[а-я]*|запрос[а-я]*|скрипт[а-я]*|документаци[а-я]*|байт[а-я]*|памяти|documentation|stack trace|code snippet|px'),
  money: /[$₽€£¥%]|\d *(?:bp[s]?|млн|млрд|тыс|руб|миллион|миллиард|usd|eur|million|billion|percent|процент)|\d[mk](?!\p{L})/u,
  quantity: /\d/u,
  measurement: /\d *(?:°|бар|мпа|мг|кг|минут|тонн|штук|единиц|bar|kg|mg|minutes|units|tons)|\d *[:/] *\d/u,
  time: terms('квартал[а-я]*|месяц[а-я]*|январ[а-я]*|феврал[а-я]*|март[а-я]*|апрел[а-я]*|ма[ейя]|ию[нл][а-я]*|август[а-я]*|сентябр[а-я]*|октябр[а-я]*|ноябр[а-я]*|декабр[а-я]*|q[1-4]|quarter|january|february|march|april|may|june|july|august|september|october|november|december'),
  relation: /(?:[:=—]| - | is | are | состав[а-я]+ | будет | станет )/u,
  question: /\?/u,
};

// A single lexical pass can exclude fragments without any routing signal.
// Training still sees the full feature space, including negative examples.
const topics = ['strategyDetail', 'confidentialTerms', 'counterparty', 'trade', 'finance', 'strategy', 'method', 'bound'] as const;
const route = new RegExp([...topics.map(key => cues[key]), cues.restricted, cues.agreement, cues.ownership]
  .map(pattern => pattern.source).join('|'), 'u');

export function describe(raw: string, inference = false) {
  const text = raw.toLowerCase().replaceAll('ё', 'е').replace(/\s+/gu, ' ').trim();
  const flags = new Set<string>();
  if (/(?:[«“"]|[\p{Ll}\d,] +)\p{Lu}\p{L}{2,}/u.test(raw)) flags.add('named');
  if (/[«“"]\p{Lu}/u.test(raw)) flags.add('quoted');
  if (inference && !flags.has('named') && !route.test(text)) return { text, flags, candidate: false };
  for (const [name, pattern] of Object.entries(cues)) if (pattern.test(text)) flags.add(name);
  if (/\d[.,]\d/u.test(raw)) flags.add('decimal');
  if (/\d\D{1,35}\d/u.test(raw)) flags.add('multiple');
  const any = (...names: string[]) => names.some(name => flags.has(name));
  const topic = any(...topics);
  const fact = any('money', 'quantity', 'named', 'quoted', 'agreement', 'measurement', 'time');
  if (topic) flags.add('topic');
  if (fact) flags.add('fact');
  // An agreement to talk with a customer does not in itself disclose a term.
  // Route concrete details, restricted information and substantive decisions.
  const detail = any('money', 'quantity', 'named', 'quoted', 'measurement', 'confidentialTerms',
    'bound', 'restricted', 'method', 'strategyDetail', 'strategy', 'finance');
  const candidate = detail && (
    (topic && (fact || any('restricted', 'ownership'))) ||
    (any('restricted', 'agreement') && (fact || any('relation', 'ownership'))) ||
    (any('ownership') && any('decimal', 'multiple', 'named')) ||
    (any('ownership', 'named', 'bound') && any('money', 'measurement')) ||
    (any('quoted') && any('relation', 'time'))
  );
  return { text, flags, candidate };
}

// Binary linguistic cues, interactions and subword features. Prefixes share
// vocabulary across Russian inflections. No feature persists after a prediction.
export function features(input: ReturnType<typeof describe>) {
  const result = new Map<string, number>();
  for (const key of input.flags) {
    result.set('f:' + key, 1);
    for (const group of ['topic', 'fact', 'restricted', 'ownership', 'money']) {
      if (group !== key && input.flags.has(group)) result.set('p:' + group + '/' + key, 0.45);
    }
  }
  for (const [word] of input.text.matchAll(/\p{L}{2,}/gu)) {
    if (word.length <= 24) result.set('w:' + word, 0.52);
    if (word.length >= 5) result.set('s:' + word.slice(0, 4), 0.4);
    if (word.length >= 7) result.set('s:' + word.slice(0, 6), 0.3);
  }
  return result;
}

export interface LinearModel {
  bias: number;
  weights: Readonly<Record<string, number>>;
}

export function score(input: ReturnType<typeof describe>, model: LinearModel) {
  let logit = model.bias;
  for (const [feature, value] of features(input)) logit += (model.weights[feature] ?? 0) * value;
  if (!Number.isFinite(logit)) throw new Error();
  return 1 / (1 + Math.exp(-logit));
}
