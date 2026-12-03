# C1. Core DTO — `@lovconf/contracts`

```ts
export type Kind = 'API_TOKEN' | 'PRIVATE_KEY' | 'PASSWORD' | 'EMAIL'
  | 'PHONE' | 'INN' | 'PASSPORT_RU' | 'INTERNAL_HOST';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type Action = 'ALLOW' | 'WARN' | 'MASK' | 'BLOCK';
export type FailureCode = 'INPUT_LIMIT' | 'INVALID_SPAN' | 'INVALID_POLICY'
  | 'DETECTOR_ERROR' | 'MASK_ERROR' | 'UNSAFE_MASK' | 'STALE'
  | 'ADAPTER_UNAVAILABLE' | 'COMMIT_FAILED';
export type Result<T> = { ok: true; value: T }
  | { ok: false; code: FailureCode };
export interface Finding {
  readonly kind: Kind;
  readonly severity: Severity;
  readonly start: number;
  readonly end: number;
  readonly ruleId: string;
}
export interface Policy {
  readonly schemaVersion: 1;
  readonly revision: string;
  readonly rules: Readonly<Record<Kind, Action>>;
}
export interface FindingAction {
  readonly finding: Finding;
  readonly action: Action;
}
export interface Decision {
  readonly action: Action;
  readonly reason: 'NO_FINDINGS' | 'POLICY_RULE' | 'CHECK_FAILED';
  readonly failureCode?: FailureCode;
  readonly findingActions: readonly FindingAction[];
}
export interface Assessment {
  readonly findings: readonly Finding[];
  readonly decision: Decision;
  readonly policyRevision: string;
}
export type ProviderId = 'chatgpt' | 'claude';
```

Правила: `start` inclusive, `end` exclusive; UTF-16 code units исходной строки (JS slice), целые, 0 ≤ start < end ≤ text.length, без разрезания surrogate pair. Никакого поля `value`, `snippet`, `raw`, хеша содержимого или свободного текста ошибки. `ruleId` — статический идентификатор правила, не производная содержимого. Стабильный порядок: start↑, end↓, kind↑, ruleId↑; точный дубль удаляется; перекрывающиеся разные категории остаются. Severity — информация о риске, а не способ автоматически переопределять policy. Входной лимит: 32 768 UTF-16 code units, ограниченный набор regex; никаких частично успешных решений на усечённом тексте. A01 экспортирует `MAX_TEXT_LENGTH` и `parsePolicy(input: unknown): Result<Policy>`; schema strict: все виды, точные enum, допустимая строковая revision (не секрет), без неизвестных полей. Конфигурация создаётся только доверенным расширением, не DOM. Невалидная policy не заменяется разрешающей по умолчанию.
