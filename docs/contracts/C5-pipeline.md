# C5. Pipeline — `@lovconf/pipeline`

```ts
import type { MaskSession } from '@lovconf/sanitizer';
export function evaluate(text: string, policy: Policy): Assessment;
export function prepareMask(
  text: string, policy: Policy, session: MaskSession
): Result<{ text: string; assessment: Assessment }>;
```

`evaluate` валидирует policy и лимит, вызывает scan → decide; ошибки → безопасный Assessment с BLOCK/CHECK_FAILED (если policy невалидна, `policyRevision` — пустая строка, не пользовательское значение). `prepareMask` заново вычисляет decision по текущему тексту/policy, требует MASK, выбирает соответствующие findings, вызывает mask, проверяет новый текст через evaluate. Разрешены только ALLOW или WARN без ошибки проверки; MASK/BLOCK → UNSAFE_MASK, новый текст не применяется. Gate очищает сессию при неудаче prepareMask, включая остаточный риск. Pipeline не имеет автоматического разрешения на отправку или I/O. Не кэшировать по хешу текста. Выход `text` — чувствительный, только in-memory; никогда не передавать в audit или произвольную ошибку.
