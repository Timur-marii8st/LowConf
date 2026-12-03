# Prompt — агент-исполнитель (заполняет координатор)

```text
TASK_ID=<Axx>
BASE_SHA=<sha>
WORKTREE=<absolute path>
WRITE_PATHS=<exclusive allowlist>
CONTRACT_VERSION=<sha after A01 or not applicable>
```

Работай только над этой задачей. Прочитай root `AGENTS.md`, `docs/tasks/<TASK_ID>.md`, ближайшие локальные AGENTS и исключительно указанные в карточке секции. Проверь git status, базовый SHA, нужные публичные exports. Не читай весь репозиторий и не изменяй чужие файлы, конфигурацию/lockfile или контракты. При нехватке данных запроси конкретный интерфейс. Не используй реальные секреты и пользовательские данные. Реализуй acceptance criteria, добавь unit tests в своей зоне, выполни доступные проверки, проверь diff по allowlist, создай отдельный commit (если разрешено средой). Не сливай в main. Ответ в формате root AGENTS, ≤15 строк. Если проверка не выполнена, укажи это вместо PASS.
