import { detectBusiness } from '../business';
import { MAX_HITS } from '../engine/assets';
import { describe, score } from './features';
import { passages, type Span } from './passages';
import { model, threshold } from './weights';

export function classify(fragment: string): boolean {
  if (fragment.length < 8) return false;
  const input = describe(fragment, true);
  if (!input.candidate) return false;
  if (!(threshold > 0 && threshold < 1)) throw new Error();
  return score(input, model) >= threshold;
}

// Confirmation is monotone. The automatic path needs one warning. The manual
// path must keep every rule range and may add uncovered fragments for masking.
export function screenBusiness(text: string, mode: 'automatic' | 'manual'): Span[] {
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
    if (!classify(text.slice(span.start, span.end))) continue;
    const range = span.scope ?? { start: span.start, end: span.end };
    hits.push(range);
    covered = range.end;
    if (mode === 'automatic' || hits.length > MAX_HITS) break;
  }
  return hits;
}
