import type { Hit } from '../protocol';

const alias = /^\[(?:api_token|api_key|private_key|password|email|phone|inn|passport_ru|internal_host|person|address|secret|фио|телефон)(?:_\d+)?\]$/iu;
const placeholder = /^(?:\*{3,}|redacted|<redacted>|\[redacted\]|placeholder|changeme|your[ _-](?:password|(?:api[ _-]?)?(?:key|token))(?:[ _-]here)?)$/iu;
const variable = /^(?:\$\{[a-z_]\w*\}|process\.env\.[a-z_]\w*)$/iu;
const credential = /(?:парол|секрет|токен|ключ|password|passwd|pwd|token|key|secret|bearer|auth|pin|пин|otp|2fa|смс|sms|код (?:входа|подтверждения|доступа))/iu;
const personalNumber = /(?:паспорт|снилс|инн|полис|телефон|мобил|карт[аы]|сч[её]т|passport|phone|mobile|bank|account|card|ssn|cvv|cvc)/iu;

// A model span can stop halfway through YOUR_API_KEY_HERE. Check the
// surrounding token so that an actual value sharing its prefix still warns.
function isPlaceholder(text: string, start: number, end: number): boolean {
  if (end - start > 128) return false;
  const before = text.slice(Math.max(0, start - 128), start).match(/[\p{L}\p{N}_.\-$[{<]*$/u)?.[0] ?? '';
  const after = text.slice(end, end + 128).match(/^[\p{L}\p{N}_.\-\]}>]*/u)?.[0] ?? '';
  const token = (before + text.slice(start, end) + after).trim().replace(/\.$/u, '');
  return alias.test(token) || placeholder.test(token) || variable.test(token) ||
    (token.startsWith('<') && token.endsWith('>') && placeholder.test(token.slice(1, -1)));
}

// Treat only ordinary navigation as noise. No DNS resolution or requests.
function publicLink(value: string, allowDocumentAnchor = false): boolean {
  if (/[\s@%\\]/u.test(value)) return false;
  const href = /^https?:\/\//iu.test(value) ? value : 'https://' + value;
  if (!URL.canParse(href)) return false;
  const url = new URL(href);
  if (!/\.[a-z]{2,}$/iu.test(url.hostname) ||
    /\.(?:internal|intranet|corp|local|lan|localhost|home|private)$/iu.test(url.hostname)) return false;
  if (credential.test(value) || /(?:invite|reset|session|login|sign[-_]?in|private|share)s?(?![a-z])/iu.test(value) ||
    /\d{7}|[\w-]{24}/u.test(value)) return false;
  for (const [name, param] of url.searchParams) {
    if (!/^(?:[a-z]|lang|locale|page|version|ref|from|sort|format|view|limit|offset|tab|mode|theme|utm_(?:source|medium|campaign))$/iu.test(name) ||
      !/^[\w.-]{1,16}$/u.test(param)) return false;
  }
  // Dotted anchors are common in standards and language references.
  if (allowDocumentAnchor && /^#section-\d{1,3}(?:\.\d{1,3}){1,4}$/u.test(url.hash) &&
    /^(?:www\.rfc-editor\.org|datatracker\.ietf\.org)$/u.test(url.hostname)) return true;
  if (allowDocumentAnchor && url.hostname === 'docs.python.org' && /^#[a-z_]{1,12}\.[a-z_]{1,12}$/u.test(url.hash)) return true;
  return !url.hash || /^#[a-z][a-z0-9_-]{0,20}$/iu.test(url.hash);
}

// Medium can split a checksum into many small SECRET and FINANCIAL spans.
// Exempt just those fragments inside a labelled digest, never an arbitrary hex key.
function checksumFragment(text: string, start: number, end: number): boolean {
  if (end - start > 8) return false;
  const left = Math.max(0, start - 192);
  const context = text.slice(left, end + 129);
  const pattern = /(?<![\p{L}\d_])(?:digest|sha-?(?:1|256|512)|md5|checksum|контрольная сумма|х[эе]ш|commit)[\s:=]{1,12}([a-f0-9]{32}|[a-f0-9]{40}|[a-f0-9]{64}|[a-f0-9]{128})(?!\w)/giu;
  for (const match of context.matchAll(pattern)) {
    const stop = left + match.index + match[0].length;
    if (start >= stop - match[1]!.length && end <= stop &&
      !credential.test(context.slice(0, match.index))) return true;
  }
  return false;
}

// A counting exercise may look like an ID. Keep nonsequential spaced numbers.
function isCounting(value: string): boolean {
  const numbers = value.split(/\s+/u);
  return numbers.length >= 6 && numbers.every((part, i) =>
    /^\d{1,3}$/u.test(part) && Number(part) === Number(numbers[0]) + i);
}

// A technical label can be a disguise. Also check explanations following
// the value (e.g. a parenthetical note), not just the adjacent field name.
const sensitiveLabel = /(?:pass[ _-]?(?:code|phrase)|document[ _-]?(?:number|id|no\b)|документ(?:а|ов|ы|е)?(?![\p{L}])|код[а-яё]*\s+(?:доступа|входа|подтверждения))/iu;
const privateNetwork = /(?:внутренн|корпоративн|приватн|локальн|интранет|internal|intranet|private|corporate|vpn)/iu;

function sensitiveContext(text: string, { start, end, category }: Hit): boolean {
  const context = text.slice(Math.max(0, start - 128), end + 128);
  return credential.test(context) || personalNumber.test(context) || sensitiveLabel.test(context) ||
    (category !== 'ID_NUMBER' && privateNetwork.test(context));
}

// Match the whole labelled field. Never drop an arbitrary dotted number,
// a valid IPv4 address, or a numeric prefix of a longer identifier.
function technicalField(prefix: string, value: string, suffix: string): boolean {
  if (value.length > 32 || !/^(?:$|[\s,;)\]]|\.(?:\s|$))/u.test(suffix)) return false;
  if (/(?:^|\s)(?:version|версия(?: по| приложения)?|chrome|chromium|firefox|node\.js|python|nginx)\s*[:=]?\s*v?$/iu.test(prefix) &&
      /^\d{1,5}(?:\.\d{1,5}){2,3}$/u.test(value)) {
    const parts = value.split('.');
    return parts.length === 3 || parts.some(part => Number(part) > 255);
  }
  if (/(?:^|\s)(?:unix[ _-]?)?timestamp\s*[:=]\s*$/iu.test(prefix)) {
    return /^1\d{9}(?:\d{3})?$/u.test(value);
  }
  if (/(?:^|\s)content-length:\s*$/iu.test(prefix)) return /^\d{1,10}$/u.test(value);
  if (/(?:^|\s)(?:ram|озу)\s*[:=]\s*$/iu.test(prefix)) {
    return /^\d{1,6}\s*(?:[kmgt]i?b|[кмгт]б)$/iu.test(value);
  }
  return prefix.endsWith('.') && /^(?:[jt]sx?|py|go|rs|java|cpp):\d{1,6}:\d{1,4}$/iu.test(value);
}

// Medium sometimes tags only the tail of a token. Require the complete
// surrounding expression, bounded on both sides, before ignoring that hit.
function ordinaryExpression(text: string, hit: Hit): boolean {
  const { start, end, category } = hit;
  if (end - start > 20) return false;
  const left = Math.max(0, start - 64);
  const window = text.slice(left, end + 64);
  function inside(pattern: RegExp): boolean {
    for (const match of window.matchAll(pattern)) {
      if (left + match.index <= start && end <= left + match.index + match[0].length) return true;
    }
    return false;
  }
  switch (category) {
    case 'PHONE':
      return inside(/(?<![\w.])new Date\(1\d{12}\)(?=\.toISOString\(\)|[);,\s]|$)/gu);
    case 'PERSON':
      return inside(/\b(?:GROUP|ORDER) BY(?= [a-z_]\w*\b)/gu) ||
        inside(/(?<!\p{L})План (?=(?:продаж|поставок|работ)(?!\p{L}))/gu);
    case 'ID_NUMBER':
      return inside(/(?<!\p{L})с \d{6,8} до \d{6,8} (?:единиц|штук|тонн|экземпляров)(?!\p{L})/gu);
    case 'ORG':
      return inside(/\bMDN Web Docs\b/gu);
    case 'URL':
    case 'URL_L2':
      return end - start === 1 && inside(/(?:^|\s)[а-яё]{5,32}(?=\s|$)/giu);
    default:
      return false;
  }
}

function significant(text: string, hit: Hit): boolean {
  const { start, end, category } = hit;
  const value = text.slice(start, end).trim();
  if (isPlaceholder(text, start, end)) return false;

  const prefix = text.slice(Math.max(0, start - 48), start);
  if (credential.test(prefix)) return true;
  if (ordinaryExpression(text, hit) && !sensitiveContext(text, hit)) return false;
  if (category === 'ID_NUMBER' && technicalField(prefix, value, text.slice(end, end + 2))) {
    return sensitiveContext(text, hit);
  }
  if (category === 'URL' || category === 'URL_L2' ||
    (category === 'SECRET' && /^https?:\/\//iu.test(value))) {
    if (sensitiveContext(text, hit)) return true;
    // When only a host is tagged, do not lose an adjacent user or query.
    if (prefix.endsWith('@') || /[\w@?&#/=%:]/u.test(text.charAt(end))) return true;
    // The model sometimes merges two bare domains into one URL span.
    const pair = /^([a-z0-9.-]+) (?:and|и) ([a-z0-9.-]+)$/iu.exec(value);
    if (pair && /(?:^|[\s(])$/u.test(prefix) &&
        /^(?:$|[\s,;)!]|\.(?:\s|$))/u.test(text.slice(end, end + 2))) {
      return !publicLink(pair[1]!) || !publicLink(pair[2]!);
    }
    return !publicLink(value, category !== 'SECRET');
  }
  if ((category === 'SECRET' || category === 'FINANCIAL') && checksumFragment(text, start, end)) {
    return false;
  }

  if (!/^[\d\s().-]+$/u.test(value) || personalNumber.test(prefix)) return true;
  const digits = value.replace(/\D/gu, '').length;
  switch (category) {
    case 'PHONE':
      return digits >= 7;
    case 'ID_NUMBER':
    case 'FINANCIAL':
      return digits >= 6 && !isCounting(value);
    case 'PERSON':
    case 'PERSON_L2':
      return digits >= 6;
    default:
      return true;
  }
}

// The caller evaluates deterministic findings separately. One significant model
// hit is enough, independent of order and of any overlapping rule hits.
export function shouldWarn(text: string, hits: readonly Hit[]): boolean {
  return hits.some(hit => hit.source === 'model' && significant(text, hit));
}
