# Архитектура MVP

## A. Структура репозитория (целевая после A00–A11)

```text
lovconf/
  AGENTS.md
  README.md
  docs/                    # требования, контракты, DAG, инструкции
  packages/
    contracts/             # типы DTO и runtime schema policy (A01)
    detection/             # чистый локальный сканер (A02)
    policy/                # решение, без мутаций и DOM (A03)
    sanitizer/             # замена + ephemeral session (A04)
    pipeline/              # композиция чистых модулей (A10)
  apps/extension/
    entrypoints/           # WXT entrypoints, composition root (A11)
    src/
      ports.ts             # контракты browser/UI/audit (A01)
      adapters/
        chatgpt/           # только ChatGPT (A05)
        claude/            # только Claude (A06)
      ui/                  # React-диалог, представление (A07)
      audit/               # локальные агрегаты (A08)
      gate/                # оркестрация попытки отправки (A11)
  tests/
    e2e/                   # локальные тестовые страницы/сценарии (A09/A12)
    evaluation/            # синтетические корпуса/метрики (A09/A12)
```

Каждый пакет имеет `src/index.ts` как публичный вход и свои unit tests (`test/`). Реализации импортируют соседние пакеты только через их публичные экспорты. WXT + TypeScript strict + React, pnpm workspace, Vitest/Playwright, GitHub Actions. A00 фиксирует совместимые версии и lockfile. Не выбирать версии вслепую по этой схеме.

## B. Зависимости и границы

```mermaid
flowchart TD
  Gate[Extension gate] --> Adapter[Provider adapter]
  Gate --> UI[React UI]
  Gate --> Audit[Local aggregates]
  Gate --> Pipeline[Pure pipeline]
  Pipeline --> Detection[Detection]
  Pipeline --> Policy[Policy]
  Pipeline --> Sanitizer[Sanitizer]
  Detection --> Contracts[Contracts]
  Policy --> Contracts
  Sanitizer --> Contracts
  Pipeline --> Contracts
  Adapter --> Ports[Extension ports]
  UI --> Ports
  Audit --> Ports
  Ports --> Contracts
```

Стрелка — разрешённый импорт/вызов, не направление потока данных. `contracts` не импортирует реализацию. Core не знает о DOM, React, Chrome APIs, network/storage; policy не вызывает detection, sanitizer не решает policy, адаптер не принимает решения о риске. Gate и entrypoints владеют сессией, конфигурацией и wiring. Зависимости между соседними адаптерами запрещены. Если необходим общий helper — запрос координатору с выделенной зоной записи, не copy-paste больших частей.

## C. Поток данных
1. Адаптер подтверждает готовность DOM и регистрирует capture listeners на известные пути отправки. На распознанной попытке синхронно отменяет исходное событие до асинхронных действий.
2. Gate получает snapshot текущего текста, revision + состояние адаптера; проверяет загруженную policy. Только один in-flight цикл на composer; неизвестные/дублированные события не порождают повторную отправку.
3. Pipeline валидирует лимиты, сканирует текст, вызывает policy. Findings содержат диапазоны UTF-16 без скопированного сырого фрагмента. UI получает только категории, счётчики и действия.
4. ALLOW: повторно проверить точное равенство snapshot и policy revision, вызвать guarded commit. WARN: одноразовое явное подтверждение текущего snapshot, новая проверка и guarded commit. BLOCK: ничего не отправлять. MASK: после выбора пользователя построить локальную замену, пересканировать; при ошибке/остаточном MASK/BLOCK не применять. При ALLOW/WARN результата — заменить текст в composer с readback, показать предпросмотр в этом же поле; не отправлять. Следующая пользовательская попытка заново проходит gate.
5. Любое изменение текста, composer, route, policy revision, потеря готовности или закрытие диалога инвалидирует ранее выданное разрешение. Commit однократен, синхронно проверяет snapshot, не обращается к API провайдера напрямую. Успешный dispatch не доказывает доставку ответа.
6. Audit по умолчанию отключён; при opt-in обновляет локальные агрегаты из ограниченного DTO. Сырые строки и карта замен остаются в оперативной памяти локального контекста, не сохраняются.

## D. Состояния gate
`READY → EVALUATING → ALLOW_COMMIT / AWAIT_WARN / AWAIT_MASK / BLOCKED`.
`AWAIT_MASK → APPLY_PREVIEW → READY` (новый пользовательский submit).
`AWAIT_WARN → REVALIDATE → COMMIT / BLOCKED / READY`.
`DEGRADED` при утрате готовности; `DISPOSED` при уходе с маршрута/остановке. При ошибке распознанного пути → BLOCKED. Если невозможно распознать/перехватить путь → DEGRADED; состояние «не защищено» видимо пользователю. Ни одного автоматического commit из состояния MASK/BLOCK/DEGRADED.

## E. Этап 2 (не реализовывать в MVP)
Отдельная оценка локальной NER/ONNX (JS/WASM, offline assets), поддержка других провайдеров, собственный доверенный composer, локальный агент Rust/Go, файлы, FastAPI + PostgreSQL, RBAC/SSO и организационные политики. Presidio/Gitleaks — возможные offline baselines; не browser runtime libraries. Не добавлять заглушки сервисов или разрешения «на будущее».
