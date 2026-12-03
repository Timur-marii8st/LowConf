# AGENTS.md — apps/extension/src/ui

**Задачи:** A07. Только отображение решения и разрешённые user choices.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C7; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Получать enum/count; не читать или дублировать raw. Не принимать решения; BLOCK без обхода, DEGRADED заметен.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/extension test` и `pnpm --filter @lovconf/extension typecheck` (после A00; для extension — целевые тесты своей зоны).
