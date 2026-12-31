import { categoryLabels } from '../../ui/copy';
import type { Category, Hit, ScanReply } from '../protocol';

export const labels: Readonly<Record<Category, string>> = {
  ...categoryLabels,
  PERSON: 'Имена людей',
  PERSON_L2: 'Имена и псевдонимы',
  ADDRESS: 'Адреса',
  ID_NUMBER: 'Идентификационные номера',
  FINANCIAL: 'Финансовые данные',
  ORG: 'Организации',
  USERNAME: 'Имена пользователей',
  URL: 'Ссылки',
  URL_L2: 'Косвенные ссылки',
  DATE_OF_BIRTH: 'Даты рождения',
  SECRET: 'Секреты',
  BUSINESS: 'Возможные коммерческие секреты',
};

type Range = { start: number; end: number };
export interface Results {
  counts: Map<Category, number>;
  ranges: Range[];
}

function boundary(text: string, offset: number): boolean {
  return Number.isInteger(offset) && offset >= 0 && offset <= text.length
    && !((text.codePointAt(offset - 1) ?? 0) > 0xffff);
}

function validHit(text: string, hit: Hit): boolean {
  return hit != null && typeof hit.category === 'string' && Object.hasOwn(labels, hit.category)
    && (hit.category === 'BUSINESS' ? hit.source === 'business' : hit.source === 'model' || hit.source === 'rule')
    && boundary(text, hit.start) && boundary(text, hit.end) && hit.start < hit.end;
}

export function summarize(text: string, reply: ScanReply): Results | null {
  if (reply?.ok !== true || !Array.isArray(reply.hits) || reply.hits.length > 256) return null;
  for (const hit of reply.hits) {
    if (!validHit(text, hit)) return null;
  }

  const counts = new Map<Category, number>();
  const ranges: Range[] = [];
  const seen = new Set<string>();
  for (const { start, end, category } of [...reply.hits].sort((a, b) => a.start - b.start)) {
    // The rule and model can report the same match.
    const key = `${category}:${start}:${end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    counts.set(category, (counts.get(category) ?? 0) + 1);

    const previous = ranges.at(-1);
    if (previous && start <= previous.end) previous.end = Math.max(previous.end, end);
    else ranges.push({ start, end });
  }
  return { counts, ranges };
}

export function mask(text: string, ranges: Range[]): string {
  let cursor = 0;
  let output = '';
  for (const { start, end } of ranges) {
    output += text.slice(cursor, start) + '[СКРЫТО]';
    cursor = end;
  }
  return output + text.slice(cursor);
}
