# Контракты v0.1

A01 зафиксирован в `main` на `c10ecb6a3b51b367d3a0d1006d433ba27166bf8f`. Изменения после фиксации проходят через координатора, решение в `DECISIONS.md` и согласованные тесты.

- [@lovconf/contracts](../packages/contracts/src/index.ts) экспортирует DTO C1, `MAX_TEXT_LENGTH`, `parsePolicy`, а также `AuditEvent`, `AuditOutcome` и `parseAuditEvent`.
- [Порты расширения](../apps/extension/src/ports.ts) экспортируют типы C6–C7, сигнатуры `CreateAdapter`, `CreateUI` и `CreateAuditSink` и реэкспортируют `parseAuditEvent`. Реализации фабрик закреплены за A05–A08.
- Ревизия policy содержит 1–64 символа ASCII. Первый символ — буква или цифра. Далее допустимы также точка, дефис и подчёркивание. Невалидная policy возвращает `INVALID_POLICY`. Невалидное событие аудита возвращает `undefined`.

## Навигация: один контракт — один файл

Не читать весь набор. Открывать только C-секции из карточки задачи. `C1` содержит базовые DTO; остальные файлы ссылаются на него.

- [C1. Core DTO — `@lovconf/contracts`](contracts/C1-core.md)
- [C2. Detection — `@lovconf/detection`](contracts/C2-detection.md)
- [C3. Policy — `@lovconf/policy`](contracts/C3-policy.md)
- [C4. Sanitizer — `@lovconf/sanitizer`](contracts/C4-sanitizer.md)
- [C5. Pipeline — `@lovconf/pipeline`](contracts/C5-pipeline.md)
- [C6. Browser port — `apps/extension/src/ports.ts`](contracts/C6-browser-port.md)
- [C7. UI + audit ports — `apps/extension/src/ports.ts`](contracts/C7-ui-audit-ports.md)
