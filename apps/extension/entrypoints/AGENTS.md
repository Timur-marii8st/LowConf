# AGENTS.md — apps/extension/entrypoints

**Задачи:** A11. WXT wiring, settings.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C6–C7; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Доверенная конфигурация local only, минимальный manifest. Не добавлять дополнительные permissions без согласования.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/extension test` и `pnpm --filter @lovconf/extension typecheck` (после A00; для extension — целевые тесты своей зоны).
