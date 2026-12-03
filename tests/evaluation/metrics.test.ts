import { describe, expect, it } from 'vitest';
import type { Corpus, Span } from './corpus.ts';
import { scoreCorpusSplit } from './metrics.ts';
import type { Observation } from './metrics.ts';

const email: Span = { kind: 'EMAIL', start: 0, end: 4 };
const password: Span = { kind: 'PASSWORD', start: 5, end: 9 };
const phone: Span = { kind: 'PHONE', start: 5, end: 9 };
const records = [
  { id: 'test-two-labels', labels: [email, password] },
  { id: 'test-safe-warning', labels: [] },
  { id: 'test-safe-failure', labels: [] },
  { id: 'test-unsafe-failure', labels: [phone] },
].map((record) => ({ ...record, text: 'mock demo', split: 'test', source: 'synthetic' } as const));

const corpus: Corpus = {
  version: 1,
  fingerprints: { dev: 'synthetic-dev-sha', test: 'synthetic-test-sha' },
  records,
};
const observed: readonly Observation[] = [
  { id: 'test-two-labels', findings: [email, email, phone], decision: { action: 'ALLOW', reason: 'POLICY_RULE' } },
  { id: 'test-safe-warning', findings: [], decision: { action: 'MASK', reason: 'POLICY_RULE' }, maskMeaning: 1 },
  { id: 'test-safe-failure', findings: [], decision: { action: 'BLOCK', reason: 'CHECK_FAILED' } },
  { id: 'test-unsafe-failure', findings: null, decision: null },
];

describe('exact-span and policy metrics', () => {
  it('matches labels one-to-one, retains zero denominators and reports macro support', () => {
    const { spans } = scoreCorpusSplit(corpus, 'test', observed);
    expect(spans).toMatchObject({
      evaluatedRecords: 3, scanFailures: 1, unscoredLabels: 1,
      perKind: {
        EMAIL: {
          tp: 1, fp: 1, fn: 0,
          precision: { numerator: 1, denominator: 2, value: 0.5 },
        },
        PASSWORD: { tp: 0, fp: 0, fn: 1, precision: { denominator: 0, value: null } },
        PHONE: { tp: 0, fp: 1, fn: 0, f1: { denominator: 1, value: 0 } },
        INN: { f1: { denominator: 0, value: null } },
      },
      micro: { tp: 1, fp: 2, fn: 1, f1: { numerator: 2, denominator: 5, value: 0.4 } },
      macro: { precision: { denominator: 2 }, recall: { denominator: 2 }, f1: { denominator: 3 } },
    });
  });

  it('keeps policy failures separate and uses all annotated safe and unsafe requests as denominators', () => {
    const { policy, maskMeaning } = scoreCorpusSplit(corpus, 'test', observed);
    expect(policy).toEqual({
      falseWarningRate: { numerator: 1, denominator: 2, value: 0.5 },
      dangerousAllowRate: { numerator: 1, denominator: 2, value: 0.5 },
      failures: { safe: 1, unsafe: 1 },
    });
    expect(maskMeaning).toEqual({ reviewed: 1, lost: 0, partlyPreserved: 1, preserved: 0 });
  });

  it('requires an observation for every fixture and rejects duplicate observations', () => {
    expect(() => scoreCorpusSplit(corpus, 'test', observed.slice(1))).toThrow('Missing observations');
    expect(() => scoreCorpusSplit(corpus, 'test', [...observed, ...observed])).toThrow('Duplicate observation');
    expect(() => scoreCorpusSplit(corpus, 'dev', observed)).toThrow('Observation ID outside selected split');
  });
});
