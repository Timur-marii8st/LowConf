# AGENTS.md — apps/extension/src/gate

**Задачи:** A11. Оркестрация, session/policy lifecycle, guarded commit.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C5–C7; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Единственный writer состояния попытки; compare snapshot и revision; MASK preview без dispatch, WARN явный выбор, BLOCK never commit. Не дублировать core.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/extension test` и `pnpm --filter @lovconf/extension typecheck` (после A00; для extension — целевые тесты своей зоны).
