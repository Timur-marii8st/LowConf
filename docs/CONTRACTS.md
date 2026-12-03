# Контракты v0.1 (спецификация для A01)

Типы ниже — предлагаемая единая граница. A01 превращает их в экспортируемый TypeScript и Zod runtime schema. Не реализовывать параллельно дубликаты типов. Изменения после A01 — через координатора, решение в `DECISIONS.md` и согласованные тесты. Названия/пути экспорта точные; сигнатуры следует сверить с фактическим кодом A01.


## Навигация: один контракт — один файл

Не читать весь набор. Открывать только C-секции из карточки задачи. `C1` содержит базовые DTO; остальные файлы ссылаются на него.

- [C1. Core DTO — `@lovconf/contracts`](contracts/C1-core.md)
- [C2. Detection — `@lovconf/detection`](contracts/C2-detection.md)
- [C3. Policy — `@lovconf/policy`](contracts/C3-policy.md)
- [C4. Sanitizer — `@lovconf/sanitizer`](contracts/C4-sanitizer.md)
- [C5. Pipeline — `@lovconf/pipeline`](contracts/C5-pipeline.md)
- [C6. Browser port — `apps/extension/src/ports.ts`](contracts/C6-browser-port.md)
- [C7. UI + audit ports — `apps/extension/src/ports.ts`](contracts/C7-ui-audit-ports.md)
