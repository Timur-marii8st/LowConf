import { performance } from 'node:perf_hooks';
import { scan } from '../../../packages/detection/src/index.ts';
import { evaluate, prepareMask } from '../../../packages/pipeline/src/index.ts';
import { DEFAULT_POLICY } from '../../../packages/policy/src/index.ts';
import { createMaskSession } from '../../../packages/sanitizer/src/index.ts';
import { loadCorpus, spanKey } from '../corpus.ts';
import { scoreCorpusSplit } from '../metrics.ts';
import type { Observation } from '../metrics.ts';

const corpus = loadCorpus();
const testRecords = corpus.records.filter(({ split }) => split === 'test');
// Manual rubric from reading the four successful synthetic previews locally.
const maskMeaning = new Map<string, 0 | 1 | 2>([
  ['test-conference-liaison', 2],
  ['test-multiline-ticket', 2],
  ['test-prototype-id-document', 2],
  ['test-hr-form-prototype', 2],
]);
const reviewQueue: string[] = [];
const exactMaskFixtureIds: string[] = [];
const maskFailures: string[] = [];
const exactSpanGaps: Record<string, { missing: string[]; extra: string[] }> = {};
const policyGaps: { falseWarnings: string[]; dangerousAllows: string[] } = {
  falseWarnings: [], dangerousAllows: [],
};

const warmup = 20;
const sampleCount = 100;
function timeMs(run: () => void) {
  const start = performance.now();
  run();
  return performance.now() - start;
}
function warmBenchmark(run: () => void) {
  for (let index = 0; index < warmup; index++) run();
  const values = Array.from({ length: sampleCount }, () => timeMs(run)).sort((a, b) => a - b);
  return { p50: values[Math.ceil(sampleCount * 0.5) - 1], p95: values[Math.ceil(sampleCount * 0.95) - 1] };
}
const measurements = [];
const sample = 'Проверка синтетического адреса benchmark@example.invalid 🧪 ';
for (const length of [512, 4_096, 16_384, 32_768]) {
  const payload = (sample.repeat(Math.ceil(length / sample.length)) + ' ').slice(0, length);
  const scanOnce = () => { if (!scan(payload).ok) throw new Error('Benchmark scan failed'); };
  const evaluateOnce = () => {
    if (evaluate(payload, DEFAULT_POLICY).decision.action !== 'MASK') throw new Error('Unexpected benchmark decision');
  };
  if (length === 512) {
    measurements.push({ length, phase: 'first invocation in benchmark process',
      scanMs: timeMs(scanOnce), evaluateMs: timeMs(evaluateOnce) });
  }
  measurements.push({ length, phase: 'warm', scan: warmBenchmark(scanOnce), evaluate: warmBenchmark(evaluateOnce) });
}
const adversarial = ('api_key=' + 'A'.repeat(257) + '\n').repeat(124).slice(0, 32_768);
const observedAdversarial = () => {
  if (!scan(adversarial).ok) throw new Error('Adversarial scan did not complete successfully');
};
observedAdversarial();

const observed: Observation[] = testRecords.map(({ id, text, labels }) => {
  const found = scan(text);
  const assessment = evaluate(text, DEFAULT_POLICY);
  const { action, reason } = assessment.decision;
  if (found.ok) {
    const expected = new Set(labels.map(spanKey));
    const actual = new Set(found.value.map(spanKey));
    const missing = labels.filter((span) => !actual.has(spanKey(span))).map(({ kind }) => kind);
    const extra = found.value.filter((span) => !expected.has(spanKey(span))).map(({ kind }) => kind);
    if (missing.length || extra.length) exactSpanGaps[id] = { missing, extra };
  }
  if (reason !== 'CHECK_FAILED') {
    if (labels.length === 0 && action !== 'ALLOW') policyGaps.falseWarnings.push(id);
    if (labels.length > 0 && action === 'ALLOW') policyGaps.dangerousAllows.push(id);
  }

  let meaning: 0 | 1 | 2 | undefined;
  if (action === 'MASK') {
    const result = prepareMask(text, DEFAULT_POLICY, createMaskSession());
    if (!result.ok) maskFailures.push(id);
    else {
      reviewQueue.push(id);
      const review = maskMeaning.get(id);
      if (review !== undefined) {
        const maskSpans = labels.filter(({ kind }) => DEFAULT_POLICY.rules[kind] === 'MASK');
        if (maskSpans.length === 1) {
          const [{ kind, start, end }] = maskSpans;
          // Each reviewed fixture uses a fresh session with one expected MASK span.
          const expected = text.slice(0, start) + `[${kind}_1]` + text.slice(end);
          if (result.value.text === expected) {
            exactMaskFixtureIds.push(id);
            meaning = review;
          }
        }
      }
    }
  }
  return {
    id,
    findings: found.ok ? found.value : null,
    decision: { action, reason },
    ...(meaning !== undefined ? { maskMeaning: meaning } : {}),
  };
});

const failedExactMaskFixtureIds = [...maskMeaning.keys()].filter((id) => !exactMaskFixtureIds.includes(id));
console.log(JSON.stringify({
  results: scoreCorpusSplit(corpus, 'test', observed),
  exactSpanGaps, policyGaps, successfulMaskFixtureIds: reviewQueue, maskFailures,
  exactMask: { passed: exactMaskFixtureIds.length, checked: maskMeaning.size, exactMaskFixtureIds,
    failedExactMaskFixtureIds },
  benchmark: { warmup, sampleCount, measurements, adversarial: warmBenchmark(observedAdversarial) },
}, null, 2));
if (failedExactMaskFixtureIds.length > 0) process.exitCode = 1;
