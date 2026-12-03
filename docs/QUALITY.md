# Проверки и метрики

## Q1. Unit / component / integration
- Vitest: независимые unit tests на границах пакетов. Ошибки, пустые строки, Unicode (surrogate pairs, combining marks, кириллица), overlaps, лимиты, точный enum, стабильный порядок, невалидные конфиги.
- Policy: table-driven тест каждой категории и комбинаций действий, включая пустой список и invalid policy. Sanitizer: повторяемость, конфликт плейсхолдера, overlapping spans, ошибка без частичного изменения, clear/reset, лимит сущностей.
- Pipeline: ошибки scan/parse → BLOCK, policy action precedence, MASK повторно сканируется; остаточные WARN только с новым submit, MASK/BLOCK отказ. Core тесты не требуют браузера.
- Adapter/UI/gate: unit/component tests в своих директориях; проверка capture/replay и DOM через Playwright в A12; fake adapters для ошибок, stale revision, double attempts, выбор не соответствует состоянию, disposable lifecycle. Агенты пишут собственные unit tests, QA добавляет независимые интеграционные тесты, не меняет реализации.

## Q2. E2E / synthetic fixtures
`tests/e2e/fixtures/` — локальные страницы имитируют формы провайдеров, отражают ожидаемые события в memory test sink (не реальные URL). Fixture не является копией актуального DOM, обновлять с согласованием владельца адаптера. `tests/e2e/specs/` — Playwright, отдельные тестовые browser profiles, сетевой allowlist для mock origin, без живых аккаунтов. E2E через загрузку собранного расширения или test-only injection seam (не в production build); явно разделить тесты адаптера и настоящего extension bundle. A09 создаёт harness; A12 — интеграционные specs. Фиксировать версию браузера, bundle и SHA.

Минимум сценариев: чистый submit click и Enter; Shift+Enter/IME не отправляют ошибочно; BLOCK; WARN confirm/cancel; WARN edit/revision change; MASK preview без submit, затем новый submit; остаточный риск; double click/Enter; смена route/composer; DOM ambiguous; error policy; replace readback mismatch; commit fail; переключение/очистка audit; отсутствие raw canary в логах, storage и запрещённых extension requests.

## Q3. Оценивание детекторов
`tests/evaluation/corpus/` — JSONL UTF-8, версия и provenance. Пример схемы (не реальный секрет):

```json
{"id":"synthetic-001","text":"Контакт: demo@example.invalid","labels":[{"kind":"EMAIL","start":9,"end":29}],"split":"dev","source":"synthetic"}
```

Индексы в UTF-16 исходного текста, валидировать программно; `split` dev/test, без близких дубликатов между ними. Категории: позитивы, hard negatives (похожие числа/хеши/слова), смешанные категории, Unicode/разная длина. Использовать явно искусственные значения (зарезервированные домены, тестовые идентификаторы). Не публиковать реальные PII/секреты даже в закрытом repo. Заморозить тестовый набор до итоговой оценки, версии корпуса и правил указывать в отчёте. Ручную разметку делать по синтетическим примерам.

Метрика точных spans: TP — одно совпадение kind/start/end с одним label, FP — лишние, FN — пропуски; P=TP/(TP+FP), R=TP/(TP+FN), F1; нулевой знаменатель = N/A. Дополнительно допустимо overlap matching, но отдельно. Per-class и micro/macro с размером выборки. False warning rate = безопасные запросы с WARN/MASK/BLOCK / все безопасные запросы (отдельно ошибки инфраструктуры). Отдельно оценить пропуск опасного запроса как ALLOW, сохранение смысла после MASK (ручная рубрика 0–2: сохранён/частично/утрачен; не отправлять данные внешней модели для оценки). Цели — P4 PRODUCT, не достигнутые результаты.

## Q4. Производительность
Фиксировать CPU/RAM, ОС, браузер, версии, corpus SHA, размер текста, режим сборки, cold/warm. Предлагаемый воспроизводимый протокол: 20 warm-up, ≥100 измерений каждого размера (0.5/4/16/32 Ki UTF-16 units), p50/p95, отдельно scan, evaluate и browser gate (время до диалога/разрешения, без ожидания человека). На лимите и при adversarial input проверять завершение, отсутствие катастрофического backtracking. p95 <300 мс — целевая гипотеза быстрых правил, не SLA. NER — отдельный benchmark без обязательного внедрения.

## Q5. CI и выпуск
A00 добавляет CI: locked install, lint, typecheck, unit, build. A09 добавляет скрипт `test:e2e` в своей зоне и запрашивает изменение root/CI у интегратора; A12 активирует обязательные интеграционные checks после готовности A11. Запрещены секреты CI, production profiles, запись raw traces. Флейк — расследовать, не отключать тест без причины. Сборку распакованного MV3 проверять на manifest/CSP и host permissions. Результаты A12: `tests/evaluation/reports/` и `tests/e2e/reports/` — краткие Markdown без raw данных, только агрегаты/фикстурные ID; версии, команды, факты, пробелы. Не заявлять, что все тесты пройдены, если они не запускались.
