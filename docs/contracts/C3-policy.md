# C3. Policy — `@lovconf/policy`

```ts
export function decide(findings: readonly Finding[], policy: Policy): Decision;
export const DEFAULT_POLICY: Policy;
```

По каждой находке ровно одно действие из `policy.rules[kind]`. Приоритет `BLOCK > MASK > WARN > ALLOW`. Пустые findings + валидная policy: ALLOW / NO_FINDINGS. При невалидной политике, неизвестном kind/действии: BLOCK / CHECK_FAILED, безопасный код. `decide` не читает текст и не исправляет политику. Никаких подтверждений внутри policy; WARN требует подтверждения gate. Предлагаемая начальная политика (A03, изменить через явную конфигурацию):

| Kind | Severity по умолчанию | Action |
|---|---|---|
| API_TOKEN, PRIVATE_KEY | CRITICAL | BLOCK |
| PASSWORD | HIGH | BLOCK |
| PASSPORT_RU | HIGH | MASK |
| INN | MEDIUM | MASK |
| EMAIL, PHONE | MEDIUM | MASK |
| INTERNAL_HOST | MEDIUM | WARN |

Отдельные правила могут определять иную severity при документировании, action остаётся за политикой. `DEFAULT_POLICY` — стартовая локальная policy для первого запуска, не fallback после ошибки загрузки. Допустимость ALLOW для секретов в организационных политиках должна быть отдельно согласована до пилота.
