import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import type { Finding, Result } from '@lovconf/contracts';
import { rules } from './rules';

function splitsSurrogatePair(text: string, offset: number): boolean {
  const before = text.charCodeAt(offset - 1);
  const after = text.charCodeAt(offset);
  return before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
}

function isValidSpan(text: string, start: number, end: number): boolean {
  return Number.isInteger(start) && Number.isInteger(end) &&
    start >= 0 && end <= text.length && start < end &&
    !splitsSurrogatePair(text, start) && !splitsSurrogatePair(text, end);
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function scan(text: string): Result<readonly Finding[]> {
  if (typeof text !== 'string') return { ok: false, code: 'DETECTOR_ERROR' };
  if (text.length > MAX_TEXT_LENGTH) return { ok: false, code: 'INPUT_LIMIT' };

  try {
    const findings: Finding[] = [];
    for (const { pattern, captures, validate, kind, severity, ruleId } of rules) {
      for (const match of text.matchAll(pattern)) {
        const span = captures
          ? captures.map(group => match.indices?.[group]).find(indices => indices !== undefined)
          : match.indices?.[0];
        if (!span || !isValidSpan(text, span[0], span[1])) {
          return { ok: false, code: 'INVALID_SPAN' };
        }

        const [start, end] = span;
        if (!validate || validate(text.slice(start, end))) {
          findings.push({ kind, severity, start, end, ruleId });
        }
      }
    }

    findings.sort((left, right) =>
      left.start - right.start || right.end - left.end ||
      compareStrings(left.kind, right.kind) || compareStrings(left.ruleId, right.ruleId));

    const unique = findings.filter((finding, i) => {
      const previous = findings[i - 1];
      return !previous || previous.start !== finding.start || previous.end !== finding.end ||
        previous.kind !== finding.kind || previous.ruleId !== finding.ruleId ||
        previous.severity !== finding.severity;
    });
    return { ok: true, value: unique };
  } catch {
    return { ok: false, code: 'DETECTOR_ERROR' };
  }
}
