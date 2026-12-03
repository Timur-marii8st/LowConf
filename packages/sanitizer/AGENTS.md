# AGENTS.md — packages/sanitizer

**Задачи:** A04. Маскирование и приватная локальная карта сессии.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C1, C4; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Не решать policy; union пересечений, transactional update, clear. Не логировать, хранить на диске или экспортировать карту.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/sanitizer test` и `pnpm --filter @lovconf/sanitizer typecheck` (после A00; для extension — целевые тесты своей зоны).
