# AGENTS.md — packages/pipeline

**Задачи:** A10. Композиция чистых пакетов.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C1–C5; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Только public exports; fail-closed при ошибке; re-scan mask; никакого commit, I/O и хранения raw.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/pipeline test` и `pnpm --filter @lovconf/pipeline typecheck` (после A00; для extension — целевые тесты своей зоны).
