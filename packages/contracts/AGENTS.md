# AGENTS.md — packages/contracts

**Задачи:** A01. DTO и схемы; единственный владелец публичных типов.

**Контекст:** root `AGENTS.md`, назначенная карточка из `docs/tasks/`, `docs/CONTRACTS.md` §C1, C6–C7; только необходимые security/quality секции из карточки.

**Локальные инварианты:** Не импортировать реализации, DOM/Chrome/React, не вводить raw поля. Изменения после freeze только отдельным согласованным PR.

**Границы:** права записи определены карточкой, не всей папкой AGENTS. Публичные экспорты не менять без согласования; не трогать manifests/lockfile/чужие тесты.

**Проверки:** `pnpm --filter @lovconf/contracts test` и `pnpm --filter @lovconf/contracts typecheck` (после A00; для extension — целевые тесты своей зоны).
