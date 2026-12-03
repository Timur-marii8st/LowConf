import type { Finding } from '@lovconf/contracts';

type Rule = Pick<Finding, 'kind' | 'severity' | 'ruleId'> & {
  readonly pattern: RegExp;
  readonly captures?: readonly number[];
  readonly validate?: (value: string) => boolean;
};

const assignmentCaptures = [1, 2, 3];
const assignmentEnd = String.raw`(?:$|[\s,;>)\]}\x60])`;
const quotedAssignment = String.raw`(?:"([^"\\\r\n]{1,256})"|'([^'\\\r\n]{1,256})')(?!\s*\+)(?=\.?${assignmentEnd})`;
const unquotedAssignment = String.raw`([^\s"'\\,;<>()[\]{}\x60]{1,256})(?=${assignmentEnd})`;
const standIn = /^(?:null|undefined|changeme|placeholder|redacted|\[redacted\]|<redacted>|\*+|your[ _-](?:password|api[ _-]?(?:token|key))(?:[ _-]here)?)$/iu;
const variableReference = /^(?:\$\{[^}]+\}|\$[A-Z_][A-Z_0-9]*|process\.env\..+)$/iu;

function assignmentPattern(labels: string): RegExp {
  return new RegExp(
    String.raw`(?<![\p{L}\p{M}\p{N}_'"\\-])(?:"(?:${labels})"|'(?:${labels})'|(?:${labels}))[ \t]{0,16}[:=][ \t]{0,16}(?:${quotedAssignment}|${unquotedAssignment})`,
    'dgiu',
  );
}

function isAssignedSecret(value: string): boolean {
  if (value.length > 256) return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && !standIn.test(trimmed) && !variableReference.test(trimmed);
}

function isAssignedToken(value: string): boolean {
  return /^[A-Za-z0-9._~+/-]{12,256}={0,2}$/u.test(value) && isAssignedSecret(value);
}

function hasPemBody(pem: string): boolean {
  const body = pem.slice(pem.indexOf('\n') + 1, pem.lastIndexOf('\n'));
  const base64 = body.replace(/[\r\n]/gu, '');
  return base64.length % 4 === 0 && /^[A-Za-z0-9+/]{14,}={0,2}$/u.test(base64);
}

function isHostname(hostname: string): boolean {
  return hostname.length <= 253 &&
    hostname.split('.').every(label => /^[A-Za-z0-9-]+$/u.test(label) &&
      !label.startsWith('-') && !label.endsWith('-'));
}

function isEmail(address: string): boolean {
  const [local = '', host = ''] = address.split('@');
  return address.length <= 254 &&
    !local.startsWith('.') && !local.endsWith('.') && !local.includes('..') &&
    isHostname(host);
}

const inn10Weights = [2, 4, 10, 3, 5, 9, 4, 6, 8];
const inn12FirstWeights = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
const inn12SecondWeights = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8];

function hasInnCheckDigit(inn: string, weights: readonly number[]): boolean {
  const sum = weights.reduce((sum, weight, i) => sum + weight * Number(inn.charAt(i)), 0);
  return (sum % 11) % 10 === Number(inn.charAt(weights.length));
}

function isInn(inn: string): boolean {
  if (inn.startsWith('00') || /^(\d)\1+$/u.test(inn)) return false;
  if (inn.length === 10) return hasInnCheckDigit(inn, inn10Weights);
  return hasInnCheckDigit(inn, inn12FirstWeights) && hasInnCheckDigit(inn, inn12SecondWeights);
}

function isPassportNumber(value: string): boolean {
  const digits = value.replace(/\D/gu, '');
  return digits.slice(0, 4) !== '0000' && digits.slice(4) !== '000000';
}

const dnsLabels = String.raw`(?:[A-Za-z0-9-]{1,63}\.){1,126}`;
const domainEnd = String.raw`(?![\p{L}\p{M}\p{N}_@-]|\.[\p{L}\p{M}\p{N}_.@-])`;
// RFC 5322 atext punctuation can precede a supported suffix in an unsupported local part.
const emailStart = String.raw`(?<![\p{L}\p{M}\p{N}.!#$%&'*+/=?^_\x60{|}~@-])`;

export const rules: readonly Rule[] = [
  {
    kind: 'API_TOKEN',
    severity: 'HIGH',
    ruleId: 'api.assign',
    pattern: assignmentPattern('(?:x[_-])?api[_-]?(?:token|key)|access[_-]?token|auth[_-]?token'),
    captures: assignmentCaptures,
    validate: isAssignedToken,
  },
  {
    kind: 'API_TOKEN',
    severity: 'HIGH',
    ruleId: 'api.bearer',
    pattern: /(?<![\p{L}\p{M}\p{N}_-])bearer[ \t]{1,16}([A-Za-z0-9._~+/-]{12,256}={0,2})(?![\p{L}\p{M}\p{N}_.~+/=-])/dgiu,
    captures: [1],
    validate: isAssignedToken,
  },
  {
    kind: 'API_TOKEN',
    severity: 'HIGH',
    ruleId: 'api.github',
    pattern: /(?<![\p{L}\p{M}\p{N}_-])(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9]{22}_[A-Za-z0-9]{59})(?![\p{L}\p{M}\p{N}_-])/dgu,
  },
  {
    kind: 'API_TOKEN',
    severity: 'HIGH',
    ruleId: 'api.sk',
    pattern: /(?<![\p{L}\p{M}\p{N}_-])sk-(?:ant-|proj-|svcacct-|(?!ant-|proj-|svcacct-))[A-Za-z0-9][A-Za-z0-9_-]{19,199}(?![\p{L}\p{M}\p{N}_-])/dgu,
  },
  {
    kind: 'PRIVATE_KEY',
    severity: 'CRITICAL',
    ruleId: 'key.pem',
    pattern: /(?<!-)-----BEGIN ((?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY)-----\r?\n(?:[A-Za-z0-9+/=]{1,128}\r?\n){1,512}-----END \1-----(?!-)/dgu,
    validate: hasPemBody,
  },
  {
    kind: 'PASSWORD',
    severity: 'HIGH',
    ruleId: 'password.assign',
    pattern: assignmentPattern('password|passwd|pwd|пароль'),
    captures: assignmentCaptures,
    validate: isAssignedSecret,
  },
  {
    kind: 'EMAIL',
    severity: 'MEDIUM',
    ruleId: 'email.ascii',
    pattern: new RegExp(
      String.raw`${emailStart}[A-Za-z0-9._%+-]{1,64}@${dnsLabels}[A-Za-z]{2,63}${domainEnd}`,
      'dgu',
    ),
    validate: isEmail,
  },
  {
    kind: 'PHONE',
    severity: 'MEDIUM',
    ruleId: 'phone.ru',
    pattern: /(?<![\p{L}\p{M}\p{N}_+-])(?:\+7|8)[ -]?(?:\([3489]\d{2}\)|[3489]\d{2})[ -]?\d{3}[ -]?\d{2}[ -]?\d{2}(?![\p{L}\p{M}\p{N}_+-])/dgu,
  },
  {
    kind: 'INN',
    severity: 'MEDIUM',
    ruleId: 'inn.checksum',
    pattern: /(?<![\p{L}\p{M}\p{N}_])\d{10}(?:\d{2})?(?![\p{L}\p{M}\p{N}_])/dgu,
    validate: isInn,
  },
  {
    kind: 'PASSPORT_RU',
    severity: 'HIGH',
    ruleId: 'passport.ru.label',
    pattern: /(?<![\p{L}\p{M}\p{N}_-])(?:паспорт(?:[ \t]{1,16}рф)?|passport(?:[ _-]ru)?)(?:[ \t]{0,16}[:=№][ \t]{0,16}|[ \t]{1,16})((?:\d{2}[ \t]\d{2}|\d{4})[ \t-]?\d{6})(?![\p{L}\p{M}\p{N}_])/dgiu,
    captures: [1],
    validate: isPassportNumber,
  },
  {
    kind: 'INTERNAL_HOST',
    severity: 'MEDIUM',
    ruleId: 'host.internal',
    pattern: new RegExp(
      String.raw`(?<![\p{L}\p{M}\p{N}._%+-])${dnsLabels}(?:internal|intranet|corp|lan|local)${domainEnd}`,
      'dgiu',
    ),
    validate: isHostname,
  },
];
