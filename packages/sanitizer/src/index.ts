import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import type { Finding, Kind, Result, Severity } from '@lovconf/contracts';

export interface MaskSession {
  clear(): void;
}

interface SessionState {
  readonly aliases: Map<string, string>;
  readonly counts: Map<Kind, number>;
}

interface MaskRange {
  readonly start: number;
  end: number;
  representative: Finding;
}

const MAX_ENTITIES = 256;
const sessions = new WeakMap<MaskSession, SessionState>();
const kinds = {
  API_TOKEN: true,
  PRIVATE_KEY: true,
  PASSWORD: true,
  EMAIL: true,
  PHONE: true,
  INN: true,
  PASSPORT_RU: true,
  INTERNAL_HOST: true,
} satisfies Record<Kind, true>;
const severityRank = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
} satisfies Record<Severity, number>;

export function createMaskSession(): MaskSession {
  const session: MaskSession = Object.freeze({
    clear() {
      sessions.set(session, { aliases: new Map(), counts: new Map() });
    },
  });
  session.clear();
  return session;
}

function isLowSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xdc00 && codeUnit <= 0xdfff;
}

function validateFindings(text: string, findings: readonly Finding[]): Result<Finding[]> {
  const validated: Finding[] = [];
  for (const finding of findings) {
    if (finding == null) return { ok: false, code: 'INVALID_SPAN' };
    const { start, end, kind, severity, ruleId } = finding;
    if (
      !Number.isInteger(start) || !Number.isInteger(end) ||
      start < 0 || start >= end || end > text.length ||
      isLowSurrogate(text.charCodeAt(start)) || isLowSurrogate(text.charCodeAt(end))
    ) {
      return { ok: false, code: 'INVALID_SPAN' };
    }
    if (
      typeof kind !== 'string' || !Object.hasOwn(kinds, kind) ||
      typeof severity !== 'string' || !Object.hasOwn(severityRank, severity) ||
      typeof ruleId !== 'string'
    ) {
      return { ok: false, code: 'MASK_ERROR' };
    }
    validated.push({ start, end, kind, severity, ruleId });
  }
  return { ok: true, value: validated };
}

function takesPriority(finding: Finding, representative: Finding): boolean {
  if (finding.severity !== representative.severity) {
    return severityRank[finding.severity] > severityRank[representative.severity];
  }
  if (finding.kind !== representative.kind) return finding.kind < representative.kind;
  return finding.ruleId < representative.ruleId;
}

function mergeOverlaps(findings: Finding[]): MaskRange[] {
  const ranges: MaskRange[] = [];
  for (const finding of findings.sort((left, right) => left.start - right.start)) {
    const previous = ranges.at(-1);
    if (!previous || finding.start >= previous.end) {
      ranges.push({ start: finding.start, end: finding.end, representative: finding });
      continue;
    }
    previous.end = Math.max(previous.end, finding.end);
    if (takesPriority(finding, previous.representative)) previous.representative = finding;
  }
  return ranges;
}

export function mask(text: string, findings: readonly Finding[], session: MaskSession): Result<string> {
  if (text.length > MAX_TEXT_LENGTH) return { ok: false, code: 'INPUT_LIMIT' };
  // With the Unicode flag this range matches only unpaired surrogate code units.
  if (/[\uD800-\uDFFF]/u.test(text)) return { ok: false, code: 'INVALID_SPAN' };

  const validated = validateFindings(text, findings);
  if (!validated.ok) return validated;
  const state = sessions.get(session);
  if (!state) return { ok: false, code: 'MASK_ERROR' };
  if (validated.value.length === 0) return { ok: true, value: text };

  // Stage all allocations and publish them together after the output is built.
  const aliases = new Map(state.aliases);
  const counts = new Map(state.counts);
  const occurrences = new Map<string, { first: number; last: number }>();
  const pieces: string[] = [];
  let cursor = 0;

  for (const { start, end, representative } of mergeOverlaps(validated.value)) {
    const { kind } = representative;
    const key = `${kind}:${text.slice(start, end)}`;
    let alias = aliases.get(key);
    if (alias === undefined) {
      if (aliases.size >= MAX_ENTITIES) return { ok: false, code: 'MASK_ERROR' };
      const count = (counts.get(kind) ?? 0) + 1;
      alias = `[${kind}_${count}]`;
      aliases.set(key, alias);
      counts.set(kind, count);
    }

    let occurrence = occurrences.get(alias);
    if (!occurrence) {
      occurrence = { first: text.indexOf(alias), last: text.lastIndexOf(alias) };
      occurrences.set(alias, occurrence);
    }
    if (occurrence.first !== -1 && (occurrence.first < start || occurrence.last + alias.length > end)) {
      return { ok: false, code: 'MASK_ERROR' };
    }

    pieces.push(text.slice(cursor, start), alias);
    cursor = end;
  }

  pieces.push(text.slice(cursor));
  const output = pieces.join('');
  sessions.set(session, { aliases, counts });
  return { ok: true, value: output };
}
