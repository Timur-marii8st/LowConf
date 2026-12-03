import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Kind } from '../../packages/contracts/src/index.ts';

const kindFlags: Readonly<Record<Kind, true>> = {
  API_TOKEN: true,
  PRIVATE_KEY: true,
  PASSWORD: true,
  EMAIL: true,
  PHONE: true,
  INN: true,
  PASSPORT_RU: true,
  INTERNAL_HOST: true,
};
export const kinds = Object.keys(kindFlags) as Kind[];
export const splits = ['dev', 'test'] as const;
export type Split = typeof splits[number];

export interface Span {
  readonly kind: Kind;
  readonly start: number;
  readonly end: number;
}

export interface CorpusRecord {
  readonly id: string;
  readonly text: string;
  readonly labels: readonly Span[];
  readonly split: Split;
  readonly source: 'synthetic';
}

export interface Corpus {
  readonly version: number;
  readonly fingerprints: Readonly<Record<Split, string>>;
  readonly records: readonly CorpusRecord[];
}

function hasFields(value: unknown, fields: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every((field) => Object.hasOwn(value, field));
}

function parseJson(source: string, location: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    // JSON.parse errors can include the source.
    throw new Error(`${location}: invalid JSON`);
  }
}

function cutsSurrogatePair(text: string, offset: number): boolean {
  const high = text.charCodeAt(offset - 1);
  const low = text.charCodeAt(offset);
  return high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff;
}

export function isSpan(value: unknown, text: string): value is Span {
  if (typeof value !== 'object' || value === null ||
      !('kind' in value) || !('start' in value) || !('end' in value)) return false;

  const { kind, start, end } = value;
  return typeof kind === 'string' && Object.hasOwn(kindFlags, kind) &&
    typeof start === 'number' && typeof end === 'number' &&
    Number.isInteger(start) && Number.isInteger(end) &&
    start >= 0 && start < end && end <= text.length &&
    !cutsSurrogatePair(text, start) && !cutsSurrogatePair(text, end);
}

export function spanKey(span: Span): string {
  return `${span.kind}:${span.start}:${span.end}`;
}

export function parseCorpusRecord(value: unknown, split: Split, location: string): CorpusRecord {
  if (!hasFields(value, ['id', 'text', 'labels', 'split', 'source']) ||
      typeof value.id !== 'string' || !/^[a-z][a-z0-9-]+$/.test(value.id) ||
      !value.id.startsWith(`${split}-`) || value.split !== split || value.source !== 'synthetic' ||
      typeof value.text !== 'string' || !value.text.trim() || !value.text.isWellFormed() ||
      !Array.isArray(value.labels)) {
    throw new Error(`${location}: invalid record`);
  }

  const labels: Span[] = [];
  const seen = new Set<string>();
  for (const label of value.labels) {
    if (!hasFields(label, ['kind', 'start', 'end']) || !isSpan(label, value.text)) {
      throw new Error(`${location}: invalid UTF-16 label`);
    }
    const key = spanKey(label);
    if (seen.has(key)) throw new Error(`${location}: duplicate label`);
    seen.add(key);
    labels.push(label);
  }

  return { id: value.id, text: value.text, labels, split, source: 'synthetic' };
}

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\p{N}/gu, '0')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

function withoutLabels(record: CorpusRecord): string {
  // Replace the union of labeled ranges. Different kinds may overlap.
  let position = 0;
  let result = '';
  for (const label of [...record.labels].sort((a, b) => a.start - b.start)) {
    if (label.start > position) result += record.text.slice(position, label.start);
    result += ' ';
    position = Math.max(position, label.end);
  }
  return result + record.text.slice(position);
}

function trigrams(text: string): Map<string, number> {
  const frequencies = new Map<string, number>();
  for (let index = 0; index + 3 <= text.length; index += 1) {
    const trigram = text.slice(index, index + 3);
    frequencies.set(trigram, (frequencies.get(trigram) ?? 0) + 1);
  }
  return frequencies;
}

function resembles(a: string, b: string): boolean {
  if (a === b) return a.length > 0;
  if (Math.min(a.length, b.length) < 16) return false;

  const otherTrigrams = trigrams(b);
  let shared = 0;
  for (const [trigram, count] of trigrams(a)) {
    shared += Math.min(count, otherTrigrams.get(trigram) ?? 0);
  }
  return (2 * shared) / (a.length + b.length - 4) >= 0.9;
}

export function validateSplitIsolation(records: readonly CorpusRecord[]) {
  const ids = new Set<string>();
  const texts = new Set<string>();
  const signatures: Record<Split, { id: string; full: string; frame: string }[]> = { dev: [], test: [] };
  for (const record of records) {
    if (ids.has(record.id)) throw new Error(`Duplicate fixture ID: ${record.id}`);
    if (texts.has(record.text)) throw new Error(`Duplicate fixture text at ID: ${record.id}`);
    ids.add(record.id);
    texts.add(record.text);
    const signature = { id: record.id, full: normalize(record.text), frame: normalize(withoutLabels(record)) };
    signatures[record.split].push(signature);
  }
  for (const a of signatures.dev) {
    for (const b of signatures.test) {
      if (resembles(a.full, b.full) || resembles(a.frame, b.frame)) {
        throw new Error(`Similar fixtures across splits: ${a.id}, ${b.id}`);
      }
    }
  }
}

function readSplit(split: Split, metadata: unknown): { fingerprint: string; records: CorpusRecord[] } {
  if (!hasFields(metadata, ['records', 'sha256']) ||
      typeof metadata.records !== 'number' || !Number.isSafeInteger(metadata.records) || metadata.records < 1 ||
      typeof metadata.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(metadata.sha256)) {
    throw new Error(`${split}: invalid corpus manifest metadata`);
  }

  const bytes = readFileSync(new URL(`./corpus/${split}.jsonl`, import.meta.url));
  const fingerprint = createHash('sha256').update(bytes).digest('hex');
  if (fingerprint !== metadata.sha256) throw new Error(`${split}: corpus fingerprint mismatch`);

  const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  if (!source.endsWith('\n')) throw new Error(`${split}: missing final newline`);
  const lines = source.slice(0, -1).split('\n');
  if (lines.length !== metadata.records) throw new Error(`${split}: corpus record count mismatch`);
  const records = lines.map((line, index) => {
    const location = `${split}.jsonl:${index + 1}`;
    return parseCorpusRecord(parseJson(line, location), split, location);
  });
  return { fingerprint, records };
}

export function loadCorpus(): Corpus {
  const manifestJson = readFileSync(new URL('./corpus/manifest.json', import.meta.url), 'utf-8');
  const manifest = parseJson(manifestJson, 'manifest.json');
  if (!hasFields(manifest, ['version', 'splits']) || manifest.version !== 1 ||
      !hasFields(manifest.splits, splits)) {
    throw new Error('Invalid corpus v1 manifest');
  }

  const dev = readSplit('dev', manifest.splits.dev);
  const test = readSplit('test', manifest.splits.test);
  const records = [...dev.records, ...test.records];
  validateSplitIsolation(records);
  return {
    version: manifest.version,
    fingerprints: { dev: dev.fingerprint, test: test.fingerprint },
    records,
  };
}
