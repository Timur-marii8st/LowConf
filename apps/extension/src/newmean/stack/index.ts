import { forest, threshold } from './forest';
import type { evidence, Verdict } from './input';
import { evaluateForest } from './predict';

export function combine(input: ReturnType<typeof evidence>, detected: boolean, decision: Verdict, previousCandidate: boolean) {
  if (!(threshold > 0.5 && threshold < 1)) throw new Error();
  const risk = evaluateForest(forest, input.vector(decision));
  // Rules and strong lexical positives never enter this function. Preserve
  // concordant decisions and require extra evidence on a newly routed span.
  if (decision === 'lower') return false;
  if (input.context && !input.direct && risk < 0.5) return false;
  if (detected) return true;
  if (decision === 'raise') {
    if (previousCandidate) return risk >= 0.25 || input.direct;
    return input.supported && risk >= threshold;
  }
  return input.eligible && (input.direct || input.corrected) && risk >= threshold;
}
