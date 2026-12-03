import type { Decision, Kind } from '../../packages/contracts/src/index.ts';
import { isSpan, kinds, spanKey } from './corpus.ts';
import type { Corpus, Span, Split } from './corpus.ts';

export interface Observation {
  readonly id: string;
  // A failed or unavailable scan has no observable spans.
  readonly findings: readonly Span[] | null;
  readonly decision: Pick<Decision, 'action' | 'reason'> | null;
  // Manual review of the masked preview: 0 lost, 1 partly preserved, 2 preserved.
  readonly maskMeaning?: 0 | 1 | 2;
}

interface Counts {
  tp: number;
  fp: number;
  fn: number;
}

function ratio(numerator: number, denominator: number) {
  return { numerator, denominator, value: denominator === 0 ? null : numerator / denominator };
}

function spanMetrics({ tp, fp, fn }: Counts) {
  return {
    tp, fp, fn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
  };
}

function macroAverage(metrics: readonly ReturnType<typeof ratio>[]) {
  const values = metrics.flatMap(({ value }) => value === null ? [] : [value]);
  return ratio(values.reduce((sum, value) => sum + value, 0), values.length);
}

function collectObservations(cases: readonly { readonly id: string }[], observed: readonly Observation[]) {
  const fixtureIds = new Set(cases.map(({ id }) => id));
  const byId = new Map<string, Observation>();
  for (const observation of observed) {
    if (!fixtureIds.has(observation.id)) throw new Error('Observation ID outside selected split');
    if (byId.has(observation.id)) throw new Error(`Duplicate observation: ${observation.id}`);
    byId.set(observation.id, observation);
  }
  if (byId.size !== cases.length) throw new Error('Missing observations for selected split');
  return byId;
}

export function scoreCorpusSplit(corpus: Corpus, split: Split, observed: readonly Observation[]) {
  const records = corpus.records.filter((record) => record.split === split);
  const observations = collectObservations(records, observed);
  const counts = Object.fromEntries(kinds.map((kind) => [kind, { tp: 0, fp: 0, fn: 0 }])) as Record<Kind, Counts>;
  let safeRecords = 0;
  let unsafeRecords = 0;
  let falseWarnings = 0;
  let dangerousAllows = 0;
  let safePolicyFailures = 0;
  let unsafePolicyFailures = 0;
  let scanFailures = 0;
  let unscoredLabels = 0;
  const maskMeaning = { 0: 0, 1: 0, 2: 0 };

  for (const record of records) {
    const observation = observations.get(record.id);
    if (!observation) throw new Error('Missing observation for selected split');

    const { findings, decision } = observation;
    const safe = record.labels.length === 0;
    const policyFailed = decision === null || decision.reason === 'CHECK_FAILED';
    if (safe) {
      safeRecords += 1;
      if (policyFailed) safePolicyFailures += 1;
      else if (decision.action !== 'ALLOW') falseWarnings += 1;
    } else {
      unsafeRecords += 1;
      if (policyFailed) unsafePolicyFailures += 1;
      else if (decision.action === 'ALLOW') dangerousAllows += 1;
    }
    if (observation.maskMeaning !== undefined) maskMeaning[observation.maskMeaning] += 1;

    if (findings === null) {
      scanFailures += 1;
      unscoredLabels += record.labels.length;
      continue;
    }
    const unmatched = new Set(record.labels.map(spanKey));
    for (const finding of findings) {
      if (!isSpan(finding, record.text)) throw new Error(`Invalid finding span: ${record.id}`);
      const category = counts[finding.kind];
      if (unmatched.delete(spanKey(finding))) category.tp += 1;
      else category.fp += 1;
    }
    for (const label of record.labels) {
      if (unmatched.has(spanKey(label))) counts[label.kind].fn += 1;
    }
  }

  const perKind = Object.fromEntries(kinds.map((kind) => [kind, spanMetrics(counts[kind])])) as
    Record<Kind, ReturnType<typeof spanMetrics>>;
  const categories = Object.values(perKind);
  const total = categories.reduce((sum, category) => ({
    tp: sum.tp + category.tp,
    fp: sum.fp + category.fp,
    fn: sum.fn + category.fn,
  }), { tp: 0, fp: 0, fn: 0 });

  return {
    version: corpus.version,
    sha256: corpus.fingerprints[split],
    split,
    records: records.length,
    spans: {
      evaluatedRecords: records.length - scanFailures,
      scanFailures,
      unscoredLabels,
      perKind,
      micro: spanMetrics(total),
      macro: {
        precision: macroAverage(categories.map((category) => category.precision)),
        recall: macroAverage(categories.map((category) => category.recall)),
        f1: macroAverage(categories.map((category) => category.f1)),
      },
    },
    policy: {
      falseWarningRate: ratio(falseWarnings, safeRecords),
      dangerousAllowRate: ratio(dangerousAllows, unsafeRecords),
      failures: { safe: safePolicyFailures, unsafe: unsafePolicyFailures },
    },
    maskMeaning: {
      reviewed: maskMeaning[0] + maskMeaning[1] + maskMeaning[2],
      lost: maskMeaning[0],
      partlyPreserved: maskMeaning[1],
      preserved: maskMeaning[2],
    },
  };
}
