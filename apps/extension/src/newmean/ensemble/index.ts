import { routedEvidence, type Verdict } from '../stack/input';
import { combine } from '../stack';
import { CLS, encode, SEP } from '../semantic/tokenizer';
import { detectBusiness } from '../business';
import { MAX_HITS } from '../engine/assets';
import { describe, score } from './features';
import { passages, type Span } from './passages';
import { model, threshold } from './weights';

function assess(fragment: string, semantic: boolean): { detected: boolean; ambiguous: boolean; input?: ReturnType<typeof describe> } {
  const skip = { detected: false, ambiguous: false };
  if (fragment.length < 8) return skip;
  const input = describe(fragment, true);
  if (!(threshold > 0 && threshold < 1)) throw new Error();
  const confidence = input.candidate ? score(input, model) : 0;
  const detected = confidence >= threshold;
  if (!semantic || confidence >= 0.95 || !/[а-яё]/iu.test(fragment)) return { detected, ambiguous: false };

  const implicit = /никому|между нами|не свет[иья]|не (?:хочу|хотим) свет|наружу не|для своих|инсайд|транш|прайс[ае] такого нет|франчайз|заморо[зж]|снимаемся с торгов|увольнен|переводим отдел|совет проголосовал|протокол о намерениях|не продлева|контрол[ья] за|обходится в|отгружаем|запасов на|чистыми|сэкономим по|не (?:болта|проболта|оглаша)|выторгова|переман|перекуп|откат[а-я]* |выкупа|поглот|распускаем|миллион|млрд|млн/iu.test(fragment);
  // The cheap lexical prefilter can return before computing public and
  // hypothetical cues. An independent semantic trigger needs those as well.
  const flags = implicit && !input.flags.size ? describe(fragment).flags : input.flags;
  const any = (...names: string[]) => names.some(key => flags.has(key));
  const ordinary = any('published', 'hypothetical', 'coordination', 'everyday', 'technical', 'inquiry', 'question') ||
    /анонсировали публично|сообщил[аи]? (?:пресс|сми)|из (?:газет|отч[её]та)|в (?:новостях|газете)|объявлен[ао]? на|опубликов|общеизвест|доступн[а-я]* (?:для )?всех|по данным|по сообщени|в отч[её]те|пресс-релиз/iu.test(fragment);
  // A commercial term alone is insufficient. Require a detail, decision,
  // confidentiality signal or a near miss from the lexical classifier.
  const possible = confidence >= 0.35 || any('restricted') || implicit ||
    (any('topic') && any('agreement', 'named', 'money', 'measurement', 'time', 'ownership')) ||
    (any('ownership', 'agreement', 'named') && any('money', 'measurement', 'quoted'));
  const protectedFact = any('restricted') && any('money', 'agreement', 'counterparty', 'finance', 'strategyDetail');
  return { input, detected, ambiguous: detected ? !protectedFact : possible && !ordinary };
}

export function classify(fragment: string): boolean {
  return assess(fragment, false).detected;
}

type Mode = 'automatic' | 'manual';
type Predict = (ids: number[]) => Promise<unknown>;

// Both passes share the exact same rule priority and UTF-16 range selection.
function* businessPass(text: string, mode: Mode): Generator<Span, Span[], boolean> {
  const rules = detectBusiness(text);
  if (rules.length > MAX_HITS || (mode === 'automatic' && rules.length)) return rules;
  const hits = [...rules];
  let cursor = 0;
  let covered = -1;
  for (const span of passages(text)) {
    if (span.start < covered) continue;
    while (cursor < rules.length && rules[cursor]!.end <= span.start) cursor++;
    const rule = rules[cursor];
    if (rule && rule.start < span.end) {
      // This sentence is covered by a rule. Do not mask an adjacent sentence
      // solely because its neighbour already contains a business fact.
      covered = Math.max(covered, rule.end);
      continue;
    }
    if (!(yield span)) continue;
    const range = span.scope ?? { start: span.start, end: span.end };
    hits.push(range);
    covered = range.end;
    if (mode === 'automatic' || hits.length > MAX_HITS) break;
  }
  return hits;
}

// Retain the pre-semantic model as an independent evaluation baseline.
export function screenBusiness(text: string, mode: Mode): Span[] {
  const pass = businessPass(text, mode);
  let step = pass.next();
  while (!step.done) step = pass.next(classify(text.slice(step.value.start, step.value.end)));
  return step.value;
}

async function resolve(fragment: string, predict: Predict, budget: { left: number }): Promise<Verdict | undefined> {
  const tokens = encode(fragment);
  try {
    if (!tokens.length) throw new Error();
    // Never use a partial review to clear a warning. A long fragment is
    // either eligible in full or retains the previous classifier's result.
    const windows = 1 + Math.max(0, Math.ceil((tokens.length - 126) / 102));
    if (windows > budget.left) return undefined;
    let lower = true;
    for (let start = 0; start < tokens.length; start += 102) {
      const ids = [CLS, ...tokens.slice(start, start + 126), SEP];
      try {
        budget.left--;
        const decision = await predict(ids);
        if (decision === 'raise') return 'raise';
        if (decision === 'keep') lower = false;
        else if (decision !== 'lower') throw new Error();
      } finally {
        ids.fill(0);
      }
      if (start + 126 >= tokens.length) break;
    }
    return lower ? 'lower' : 'keep';
  } finally {
    tokens.fill(0);
  }
}

// The two previous variants are kept for ablation tests. Production callers
// always use the full cascade. Never accept a variant over extension messages.
export type Variant = 'legacy' | 'preprocess' | 'stack';
export async function screenWithSemantics(
  text: string, mode: Mode, predict: Predict, variant: Variant = 'stack',
): Promise<Span[]> {
  const pass = businessPass(text, mode);
  // Reserve capacity across the document so a dense header cannot consume
  // all 24 calls. The rules and lexical model always cover the entire input.
  const sections = Math.min(4, Math.max(1, Math.ceil(text.length / 8192)));
  const budget = { left: 0 };
  let unlocked = 0;
  const local = new Map<string, boolean>();
  let step = pass.next();
  while (!step.done) {
    const { start, end } = step.value;
    const fragment = text.slice(start, end);
    const allowance = (1 + Math.floor(start * sections / text.length)) * 24 / sections;
    if (allowance > unlocked) {
      budget.left += allowance - unlocked;
      unlocked = allowance;
    }
    const cached = local.get(fragment);
    if (cached !== undefined) {
      step = pass.next(cached);
      continue;
    }
    const { detected, ambiguous, input } = assess(fragment, true);
    let result = detected;
    if (budget.left && (ambiguous || !detected && variant !== 'legacy' &&
        fragment.length >= 8 && /[а-яё]/iu.test(fragment) &&
        !/^(?:(?:[а-яё]+\s+)?\d+(?:[.,]\d+)?\s*%[.!]?\s*){1,2}$/iu.test(fragment))) {
      const extra = variant === 'legacy' ? undefined : routedEvidence(fragment, ambiguous, input);
      // Avoid loading RuBERT when no possible vote can change the result.
      if (ambiguous || (extra?.eligible && (extra.supported || extra.corrected))) {
        const decision = await resolve(fragment, predict, budget);
        if (decision !== undefined) {
          if (variant === 'stack' && extra) result = combine(extra, detected, decision, ambiguous);
          else {
            const lexical = detected || !!extra?.normalizedPositive();
            result = decision === 'raise' || (decision === 'keep' && lexical);
          }
          local.set(fragment, result);
        }
      } else if (local.size < 128) {
        // Repeated non-candidates are common in pasted tables. Never cache
        // a skip caused by the budget, which may grow in a later section.
        local.set(fragment, false);
      }
    }
    step = pass.next(result);
  }
  return step.value;
}
