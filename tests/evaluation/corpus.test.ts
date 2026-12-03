import { describe, expect, it } from 'vitest';
import { kinds, loadCorpus, parseCorpusRecord, validateSplitIsolation } from './corpus.ts';

const row = {
  id: 'dev-hand-annotated',
  text: '🔬 abc',
  split: 'dev',
  source: 'synthetic',
  labels: [{ kind: 'EMAIL', start: 3, end: 6 }],
};

describe('corpus validation', () => {
  it('loads the locked files and includes positives for each kind and negatives in each split', () => {
    const { records } = loadCorpus();
    for (const split of ['dev', 'test']) {
      const partition = records.filter((record) => record.split === split);
      expect(partition.some((record) => record.labels.length === 0)).toBe(true);
      expect(new Set(partition.flatMap((record) => record.labels.map(({ kind }) => kind))))
        .toEqual(new Set(kinds));
    }
  });

  it('accepts UTF-16 offsets after an astral character and rejects a cut surrogate', () => {
    expect(parseCorpusRecord(row, 'dev', 'sample').labels).toEqual(row.labels);
    expect(() => parseCorpusRecord({
      ...row, labels: [{ kind: 'EMAIL', start: 1, end: 3 }],
    }, 'dev', 'sample')).toThrow('sample: invalid UTF-16 label');
  });

  it('rejects duplicate annotations and split mismatches', () => {
    expect(() => parseCorpusRecord({
      ...row, labels: [...row.labels, ...row.labels],
    }, 'dev', 'sample')).toThrow('sample: duplicate label');
    expect(() => parseCorpusRecord(row, 'test', 'sample')).toThrow('sample: invalid record');
  });

  it('rejects a shared template with different labeled text across splits', () => {
    const prefix = 'Place the mock contact in the empty field: ';
    const a = parseCorpusRecord({
      ...row, text: `${prefix}one@example.invalid`,
      labels: [{ kind: 'EMAIL', start: prefix.length, end: prefix.length + 'one@example.invalid'.length }],
    }, 'dev', 'sample');
    const b = parseCorpusRecord({
      ...row, id: 'test-second', split: 'test', text: `${prefix}another@example.net`,
      labels: [{ kind: 'EMAIL', start: prefix.length, end: prefix.length + 'another@example.net'.length }],
    }, 'test', 'sample');
    expect(() => validateSplitIsolation([a, b])).toThrow('Similar fixtures across splits');
  });
});
