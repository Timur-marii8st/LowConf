# Карта задач / DAG

Список — план, не отчёт о готовности. Все задачи изначально TODO, A00 станет READY после выбора основы репозитория. Координатор ведёт фактический статус отдельно (`STATUS.md`). Ни одна задача не позволяет изменять чужие пути. Manifest/lockfile/CI — исключительная зона интегратора/A00.

| ID | Задача | Зависит от (MERGED) | Исключительные пути записи (плюс тесты внутри) |
|---|---|---|---|
| [A00](A00.md) | Каркас, CI | — | root tooling/manifests; manifests пакетов; WXT config; `docs/tasks/STATUS.md` |
| [A01](A01.md) | DTO, schema, ports | A00 | `packages/contracts/src/`, `packages/contracts/test/`, `apps/extension/src/ports.ts` |
| [A02](A02.md) | Detection | A01 | `packages/detection/src/`, `packages/detection/test/` |
| [A03](A03.md) | Policy | A01 | `packages/policy/src/`, `packages/policy/test/` |
| [A04](A04.md) | Sanitizer | A01 | `packages/sanitizer/src/`, `packages/sanitizer/test/` |
| [A05](A05.md) | ChatGPT adapter | A01 | `apps/extension/src/adapters/chatgpt/` |
| [A06](A06.md) | Claude adapter | A01 | `apps/extension/src/adapters/claude/` |
| [A07](A07.md) | UI | A01 | `apps/extension/src/ui/` |
| [A08](A08.md) | Local audit + opt-in settings | A01 | `apps/extension/src/audit/` |
| [A09](A09.md) | QA harness + corpus | A01 | `tests/e2e/`, `tests/evaluation/` |
| [A10](A10.md) | Pure pipeline | A02, A03, A04 | `packages/pipeline/src/`, `packages/pipeline/test/` |
| [A11](A11.md) | Gate + wiring | A05, A06, A07, A08, A09, A10 | `apps/extension/src/gate/`, `apps/extension/entrypoints/` |
| [A12](A12.md) | Independent hardening, evidence | A11 | `tests/e2e/specs/`, `tests/e2e/reports/`, `tests/evaluation/reports/` |

A00 creates build-safe entry placeholders if required, after merge exclusively transfers ownership to listed tasks. A09 owns all test dirs until merge; A12 owns only specified integration/report paths afterwards. Any fixture change in A12 requires separate owner-approved task (or reassign paths explicitly). A10 does not need A05–A09; start immediately once A02–A04 merged. A11 after all stated dependencies. A12 may create new specs/ reports only and file targeted defects; fixes go to respective owners and are retested. No uncoordinated edits to this index.

## Recommended launch waves
- Foundation: A00 → A01 (sequential, review contract freeze).
- Wave 1: up to 8 independent tasks A02–A09; limit concurrency by available worktrees, compute and review capacity. Keep A02–A04 priority for critical path.
- Wave 2: A10 when core ready, in parallel with unfinished A05–A09.
- Wave 3: A11 integration.
- Wave 4: A12 hardening; if defects, reopen targeted tasks, rerun checks. Product pilot and customer discovery run independently, not as coding agent tasks.
