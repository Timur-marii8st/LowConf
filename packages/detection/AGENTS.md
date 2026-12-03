# AGENTS.md — packages/detection

**Задачи:** A02. Локальный scan, детерминированные правила и валидаторы.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C1–C2; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Точные UTF-16 spans; без I/O, текстовых ошибок и изменения входа. Ограничения regex/Unicode. Стабильные ruleId, тесты позитивов и hard negatives.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/detection test` и `pnpm --filter @lovconf/detection typecheck` (после A00; для extension — целевые тесты своей зоны).
