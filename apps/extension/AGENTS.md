# AGENTS.md — apps/extension

**Задачи:** A01, A05–A08, A11. Браузерная интеграция; область конкретной карточки обязательна.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C6–C7; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Не делать прямой запрос к провайдеру. Минимальные permissions, known paths, degraded status, no raw logs. Общий ports.ts — A01, gate/entrypoints — A11; WXT config — интегратор.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/extension test` и `pnpm --filter @lovconf/extension typecheck` (после A00; для extension — целевые тесты своей зоны).
