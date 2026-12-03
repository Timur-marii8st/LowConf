# AGENTS.md — apps/extension/src/adapters/chatgpt

**Задачи:** A05. Адаптер только для ChatGPT.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C6; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Синхронно cancel known submit; stale check и guarded replay. Не трогать Claude, gate, UI. Не выдавать fixture за проверенный live DOM.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/extension test` и `pnpm --filter @lovconf/extension typecheck` (после A00; для extension — целевые тесты своей зоны).
