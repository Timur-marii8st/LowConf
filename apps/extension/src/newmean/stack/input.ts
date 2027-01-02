import { describe, score } from '../ensemble/features.ts';
import { model, threshold } from '../ensemble/weights.ts';
import { prepare } from '../russian/index.ts';

export type Verdict = 'lower' | 'keep' | 'raise';
const lexical = [
  'agreement', 'bound', 'confidentialTerms', 'coordination', 'counterparty', 'decimal',
  'everyday', 'finance', 'hypothetical', 'inquiry', 'measurement', 'method', 'money',
  'multiple', 'named', 'ownership', 'published', 'quantity', 'question', 'quoted',
  'relation', 'restricted', 'strategy', 'strategyDetail', 'technical', 'time', 'trade',
];
const russian = [
  'amount', 'terms', 'operations', 'knowhow', 'financial', 'secrecy', 'public',
  'hypothetical', 'routine', 'action', 'specific', 'typo', 'slang',
];

// Use the same feature order and lexical predictions in the trainer and both
// inference paths. Semantic input stays cased and retains the original wording.
export function evidence(fragment: string, prepared = prepare(fragment), original = describe(fragment)) {
  const { normalized, flags } = prepared;
  const cleaned = normalized === fragment ? original : describe(normalized);
  const has = (...keys: string[]) => keys.some(key => flags.has(key));
  const cue = (...keys: string[]) => keys.some(key => original.flags.has(key) || cleaned.flags.has(key));
  // Business shorthand often lacks a currency or even a digit. In contrast,
  // consumer purchases, routine calendars and cited sources contain both.
  const text = cleaned.text;
  const trading = /выторг|скостим|накидыва|отстег|уступим|не отдадим|ниже .{1,40}не|торгуем|накручива|закуп|сбы[тч]|лот[ауе]? |дилер|объем|на руки|доплат|аванс|рассрочк|надбавк|перекуп|отступн|за (?:штук|ящик|парти|единиц|кило|тонн|метр)|в минус|в ноль/u.test(text);
  const business = /контрольн.{1,6} пакет|переман|расформир|расходи[мт]ся|сворачива|заморажи|испыта[нт]|прототип|конвейер|производ|цех|линейк|перевозчик|франши|дистриб|переводим|дебитор|персонал|команд[ауеы]|отдел[аеу] |заказ[аыеу]|акционе|закрыва|сним[ае]м с|отказал.{1,5} от|запас[ао]|контрагент|розни[цч]|недостач|недобор|возврат|платеж|дивиденд|портфел/u.test(text);
  const process = /(?:нагре|остуж|охлаж|выдер|сушим|давлени|обжиг|примес|брак|варим|прессу|покрыти|дозир|присад|осад[ок]|фильтрац|браку|залива|температур|градус|компонент|спека|скорин|вес призна|отсека)[а-я]*/u.test(text);
  const personal = /квартир|аренд[ауеы] жилья|подар[ок]|поездк|семейн|путешеств|турист|гостиниц|брониро|билет|отпуск|посылк|гонорар за лекци|ресторан|кофе|ужин|обед|покупк.{1,5} в магазин|на дач|сосед|свадьб|театр|тренировк|школьн|учебник|студент|родител|купон|рекламн.{1,6} акци/u.test(text);
  const cited = /опубликов|официальн|на витрин|по данным|в сми|пресс.релиз|по сообщени|в новост|в газет|из отчет|обнародов|из открыт|приведен.{0,3} в|на выставк|объявлени[иея]|общедоступ|из статьи/u.test(text);
  const context = personal || cited || has('public', 'hypothetical', 'routine') ||
    cue('published', 'hypothetical', 'everyday', 'coordination', 'technical');
  const restricted = has('secrecy') || cue('restricted');
  const domain = trading || business || process || has('terms', 'operations', 'knowhow', 'financial') ||
    cue('finance', 'trade', 'method', 'confidentialTerms', 'strategyDetail', 'counterparty', 'strategy');
  const assertion = /(?<![а-я])[а-я]{3,}(?:аем|яем|уем|ем|им|или|али|нули|лись)(?![а-я])/u.test(text);
  const action = has('action') || cue('agreement') || assertion;
  const detail = has('specific', 'amount') || cue('named', 'quoted', 'money', 'quantity', 'time', 'measurement');
  const eligible = (domain && (action || detail || restricted || cue('ownership', 'relation'))) ||
    (restricted && (detail || action || cue('ownership'))) ||
    (detail && (action || cue('ownership', 'quoted', 'measurement') || has('slang'))) ||
    (has('amount') && !text.includes('%'));
  const direct = restricted && (action || domain);
  let raw: number | undefined;
  let normal: number | undefined;
  function predictions() {
    raw ??= score(original, model);
    normal ??= cleaned === original ? raw : score(cleaned, model);
    return [raw, normal] as const;
  }
  return {
    context,
    normalizedPositive: () => cleaned.candidate && predictions()[1] >= threshold,
    direct,
    corrected: has('typo', 'slang') && !context,
    // On newly routed passages, insist on an attributed decision, a
    // concrete trade condition or a measured process, not just a number.
    supported: direct || (!context && (
      (domain && detail && (has('action') || cue('ownership', 'agreement'))) ||
      (has('terms', 'operations', 'financial', 'knowhow') && has('action')) ||
      (has('terms', 'financial') && has('slang', 'typo', 'amount')) ||
      (has('knowhow') && cue('measurement', 'multiple', 'decimal')) ||
      (trading && has('amount', 'slang'))
    )),
    eligible: eligible && (!context || direct) && (!cue('inquiry', 'question') || action || restricted),
    vector(verdict: Verdict) {
      return [
        ...predictions(), verdict === 'raise' ? 1 : verdict === 'lower' ? -1 : 0,
        ...lexical.map(key => Number(cue(key))),
        ...russian.map(key => Number(flags.has(key))),
        Number(domain), Number(detail), Number(action), Number(context), Number(restricted),
        ...[trading, business, process, personal, cited, assertion].map(Number),
      ];
    },
  };
}

// A cheap lexical miss may still be a colloquial amount or misspelling.
// Avoid two full lexical scans when neither stage found a usable cue.
export function routedEvidence(fragment: string, ambiguous: boolean, original?: ReturnType<typeof describe>) {
  const prepared = prepare(fragment);
  const flags = prepared.flags;
  if (!ambiguous && !original?.flags.size && prepared.normalized === fragment &&
      (!flags.size || (flags.size === 1 && flags.has('specific')))) return;
  return evidence(fragment, prepared, original?.flags.size ? original : undefined);
}
