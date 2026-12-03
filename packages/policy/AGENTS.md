# AGENTS.md — packages/policy

**Задачи:** A03. Чистое решение по политикам.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C1, C3; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Не читать сырой текст. BLOCK > MASK > WARN > ALLOW. Invalid policy → BLOCK; не принимать подтверждения.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/policy test` и `pnpm --filter @lovconf/policy typecheck` (после A00; для extension — целевые тесты своей зоны).
