import { kinds, loadCorpus, splits } from './corpus.ts';

try {
  const corpus = loadCorpus();
  const summary = Object.fromEntries(splits.map((split) => {
    const records = corpus.records.filter((record) => record.split === split);
    const labels = records.flatMap((record) => record.labels);
    const safeRecords = records.filter((record) => record.labels.length === 0).length;
    return [split, {
      records: records.length,
      safeRecords,
      unsafeRecords: records.length - safeRecords,
      labels: Object.fromEntries(kinds.map((kind) => [kind, labels.filter((label) => label.kind === kind).length])),
      sha256: corpus.fingerprints[split],
    }];
  }));
  console.log(JSON.stringify({ version: corpus.version, splits: summary }, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Corpus validation failed');
  process.exitCode = 1;
}
