# AGENTS.md — apps/extension/src/audit

**Задачи:** A08. Локальные агрегаты, opt-in настройки.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C7; только необходимые security/quality секции из карточки.

**Локальные инварианты:** OFF default; strict DTO, без raw, хешей и IDs событий. Только local storage; ошибка не разрешает отправку.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/extension test` и `pnpm --filter @lovconf/extension typecheck` (после A00; для extension — целевые тесты своей зоны).
