# Текущий статус задач

Единственный писатель — координатор. READY только после проверки зависимостей и базового SHA.

| ID | State | Owner | Base SHA | Commit | Checks / blocker |
|---|---|---|---|---|---|
| A00 | MERGED | coordinator | d7154b4 | 5e67195 | Независимое ревью; frozen install / lint / typecheck / test (0 тестов) / build; MV3 без разрешений, service worker запустился в Chromium 158 |
| A01 | MERGED | a01_contracts | 07d0fa2 | 81acfd8 | Freeze `c10ecb6`; независимое ревью; lint / typecheck / 52 теста / build |
| A02 | MERGED | a02_detection, a02_boundary_fix | c10ecb6 | ce49ba0 | Независимое ревью и регрессии, 76 тестов, typecheck |
| A03 | MERGED | a03_policy | c10ecb6 | 90e6694 | Независимое ревью, 32 теста, typecheck |
| A04 | MERGED | a04_sanitizer | c10ecb6 | 56b9305 | Независимое ревью, 21 тест, typecheck |
| A05 | MERGED | a05_native_submit | af92195 | 4c428ab | Регрессии native submit и dirty Enter, 24 теста, live UNVERIFIED |
| A06 | MERGED | a06_native_submit | af92195 | 525f2af | Регрессии native submit и дублей, 28 тестов, live UNVERIFIED |
| A07 | MERGED | a07_ui, a07_consent_fix | c10ecb6 | 297513d | Независимое ревью и регрессия, 7 тестов, typecheck |
| A08 | MERGED | a08_audit | c10ecb6 | a0b4794 | Независимое ревью, 7 тестов, typecheck |
| A09 | MERGED | a09_qa | c10ecb6 | dbc24b0 | Независимое ревью, 7 smoke в Chromium, frozen test v1: 28 записей |
| A10 | MERGED | a10_pipeline | 3a128d2 | 842e831 | Независимое ревью, 18 тестов, typecheck |
| A11 | MERGED | a11_gate | 17451d0 | 88dd138 | Два независимых ревью и регрессии, 87 тестов расширения, live DEGRADED |
| A12 | MERGED | a12_hardening | efc8f27 | 1fa1e8f | Независимое ревью, 302 теста и 63 E2E, корпус и отчёты |

Проверка корпуса и Chromium E2E входят в workflow CI. Удалённое исполнение имеет статус UNVERIFIED.

Пилот заблокирован. Живые пути Chrome и Edge, ранняя передача черновика и отзыв разрешений при перезапуске MV3 worker имеют статус UNVERIFIED. Production-адаптеры показывают DEGRADED. См. [браузерную матрицу](../../tests/e2e/reports/A12.md) и [оценку корпуса](../../tests/evaluation/reports/A12.md).

## Эксперимент N · NewMean Medium

Отдельная сборка после A12. Публичный контракт c10ecb6 остаётся замороженным. Предупреждения модели в чаты не включены. Измерения приведены в [описании эксперимента](../../apps/extension/src/newmean/README.md).

| ID | State | Owner | Base SHA | Commit | Проверки |
|---|---|---|---|---|---|
| N00 | MERGED | coordinator | 128ae92 | 6e24fbf, ceb4d52 | Артефакты и лицензии, поздняя загрузка панели только в отдельной сборке |
| [N01](N01.md) | MERGED | ner_engine | 6e24fbf | 6fe05d5 | 13 тестов, локальный WASM и проверка целостности |
| [N02](N02.md) | MERGED | ner_panel | 6e24fbf | 522e2b0 | 17 тестов ручной проверки, отмены и скрытия |
| [N03](N03.md) | MERGED | ner_tests | 6e24fbf | 5bef953, 4352807 | 4 проверки Chromium, после ревью отмена повторена 5 раз |
| Интеграция | MERGED | coordinator, ner_review | 128ae92 | f1945ff | Независимое ревью, lint, typecheck, 332 теста, корпус, обе сборки, 63 обычных и 4 экспериментальных E2E в Chromium 158 |

Скрипты сайтов и background в обеих сборках побайтово совпали. В Chromium на test v1 найдено полное покрытие 17/18 фрагментов с учётом правил, есть сигналы на 8/12 строк без разметки. Пилот по-прежнему заблокирован. Выполнение нового CI на GitHub не проверялось.

## Автоматическая проверка · M

База 10437956b823b713892ec0effe9870174843c2a5 после N03. Ветки codex/auto-M01…M04, интеграция codex/auto-integration. Контракты A01 и разрешения остаются замороженными.

| ID | Владелец | Зависимости | Зона записи | Локальный SHA и результат |
|---|---|---|---|---|
| M01 | chat_dom | N03 | apps/extension/src/adapters/experimental | 4c66d68, b43b377 MERGED |
| M02 | async_gate | N03 | gate/index.ts, gate/automatic.test.ts | e934bdf MERGED |
| M03 | precision | N03 | newmean/precision | d7e79ac MERGED |
| M04 | browser_tests | N03, профили M01, сценарии M02 | tests/ner/automatic.spec.ts | 71d481d MERGED |
| M00 | coordinator | M01–04 | точки входа, частный транспорт, движок, интеграция, документация | 9ae51a5, 1b8af1e, 8cfa6d8 MERGED |
| M05 | review_gate | M01–03 | только чтение | 3c81c49 REVIEW, исправления b43b377, 1b8af1e, 8cfa6d8 |
| M06 | review_transport | M00 | только чтение | 9ae51a5 REVIEW, исправление 1b8af1e |

Независимые ревью в отдельных worktree выявили позднюю проверку нативного submit при повторе клика, пропуск отдельных ссылок доступа и остатки вычислений в памяти WASM. Добавлены регрессии в Chromium, проверки ссылок, восстановления памяти и границ внутреннего канала. Локальная история сохранена в codex/auto-integration. На GitHub опубликованы объединённые изменения через GitHub App с проверкой SHA дерева.

**Локальная интеграция**. Lint, typecheck, 398 тестов, test:corpus, обе сборки, 63 штатных и 20 экспериментальных проверок Chromium. [Измерения и ограничения](../../apps/extension/src/newmean/README.md). Пилот заблокирован. Следующая волна — расширенная независимая разметка по категориям модели, проверка поведения настоящих редакторов и времени передачи черновиков на тестовых аккаунтах. Проверки на живых сайтах и Edge остаются UNVERIFIED.

## Качество и производительность · Q

База ed455812781955ac21b75bf8811936a0652ee9da после M00–M06. Контракты A01 и D11 заморожены. У каждого исполнителя worktree lovconf-Qxx и ветка codex/quality-Qxx.

| ID | Владелец | Зависимости | Зона записи | Статус |
|---|---|---|---|---|
| Q01 | sample | M00 | tests/evaluation/holdout/ | MERGED c9d7836 |
| Q02 | filter | M03 | apps/extension/src/newmean/precision/ | MERGED caf2bfe, f19140a |
| Q03 | performance | M01 | apps/extension/src/adapters/experimental/ | MERGED 4bc4323, d5c26f3, 6f7ab27 |
| Q00 | coordinator | M00, интеграция Q01–03 | CI, документация, тесты и интеграция | MERGED 7c28ebd, b773a3e, 7bca841, ea7774b |
| Q04 | review_q | Q01, Q03 и запуск Chromium | ревью без записи | REVIEW db28b63 |
| Q05 | review_filter | Q02 | ревью без записи | REVIEW caf2bfe |

Локальные SHA относятся к веткам worktree. В GitHub изменения объединены по деревьям. [Предыдущие таймауты MV3](https://github.com/Timur-marii8st/LowConf/actions/runs/52826969788) устранены выбором полного Chromium для расширений. [Проверка GitHub Actions на 4f8ed0f](https://github.com/Timur-marii8st/LowConf/actions/runs/52949588925) прошла, включая обычный и экспериментальный наборы.

После независимых ревью восстановлена инвалидация разрешений при переносе элементов из iframe, добавлены проверки контекста с обеих сторон технических значений и внутренних ссылок. [Отчёт Q](../../tests/evaluation/reports/Q.md) содержит результаты на новой независимой выборке и счётчики работы наблюдателя. Следующий приоритет — пропуски конфиденциальных сведений о компаниях и ссылок с закрытым доступом на новых независимых примерах. Пилот по-прежнему заблокирован до проверки живых редакторов и времени передачи черновиков.

Локально на интеграции ea7774b прошли lint, typecheck, проверка типов браузерных тестов, 425 тестов Vitest, валидация корпуса и обе сборки. В Chromium прошли 63 штатных и 26 экспериментальных сценариев. Тестовые страницы работали с заблокированной внешней сетью.

## Длинные тексты, коммерческие сведения и живые редакторы · R

База aec3946e70f1b1bb46221a24639e1d479459757f после Q00–Q05. Ветки codex/enterprise-Rxx, worktree lovconf-Rxx. Контракты A01 и разрешения заморожены.

| ID | Владелец | Зависимости | Зона записи | Статус |
|---|---|---|---|---|
| R01 | business | Q00 | apps/extension/src/newmean/business/ | DONE · 3783ccd |
| R02 | noise | Q02 | apps/extension/src/newmean/precision/ | DONE · 6205154 |
| R03 | compute | Q00 | apps/extension/src/newmean/vendor/engines/, тест движка, tools/newmean/ | DONE · 625ebb2 |
| R00 | coordinator | Q00, R01–05 | интеграция, сборки, производительность, E2E, документация | DONE локально · live UNVERIFIED |
| R04 | review_r | R00 на f7b66e3 | независимое ревью без записи | REVIEW |
| R05 | blind_business | Q00 | tests/evaluation/commercial/ | DONE · ceed4cc |

По результатам R04 исправлены обработка вопросов об условиях NDA, путаница годов и сумм, срабатывания на HTTP-лимитах и текст подсказки при совмещении деловых и других рисков. R05 подготовлен отдельно от детектора. [Метрики R](../../tests/evaluation/reports/R.md) включают контрольные выборки, ограничения и проверку доступа к реальным сайтам.

На интеграции 7982167 прошли lint, typecheck, проверка типов браузерных тестов, 445 тестов Vitest, валидация корпуса, сборки build и build:ner, 63 браузерные проверки обычной сборки и стенда, 29 проверок экспериментальной сборки. На реальных сайтах подтверждён только DEGRADED вне редактора. Совместимость с отправкой не подтверждена.

## Новые чаты, деловые сведения и задержка · S

База 960f9fed2750608b540df41180f890184f3e83ab. Отдельные ветки codex/expand-Sxx и worktree lovconf-Sxx. Задачи S01–03 независимы от изменений доменов и ProviderId, границы D11–12 сохраняются.

| ID | Владелец | Зависимости | Зона записи | Статус |
|---|---|---|---|---|
| S01 | facts | R01 | apps/extension/src/newmean/business/ | MERGED · 75aa006 |
| S02 | precision_s | R02 | apps/extension/src/newmean/precision/ | MERGED · 06366c8 |
| S03 | latency_s | R03 | apps/extension/src/newmean/automatic/infer.test.ts и vendor/engines/builtin.js | MERGED · 6604a7f |
| S00 | coordinator | R00 | общая интеграция, сборки и отчёт | MERGED · 8b5938c |
| S04 | coordinator | D13 | частные профили, gate, entrypoints и браузерные проверки | MERGED · 57a4498, 8bef78a |
| S05 | coordinator | D14 | параллельный транспорт, настройки сборки и проверка окон | MERGED · 7ab9363 |
| S05b | latency_s | 05943c8 | отдельный worktree S05, entrypoints/offscreen и src/newmean/parallel | MERGED · a1a0760 |
| S06 | review_sites | S04 | независимое ревью без записи в S06 | REVIEW · a9689bf, 8bef78a |
| S07 | review_pool | S05 | независимое ревью без записи в S07 | REVIEW · a9689bf |

В S06 подтверждены и исправлены две проблемы высокого приоритета. Требуется локальная связь поля и кнопки с одним владельцем формы. Отмена известных событий сохраняется после удаления редактора. Повторное ревью подтвердило исправления. После S07 проверены ошибки одновременных запросов и смена ревизии для обоих вариантов транспорта.

Локально прошли lint, typecheck, проверка типов браузерных тестов, 473 теста Vitest, валидация корпуса и обе сборки. В Chromium прошли 34 проверки с моделью и 63 проверки обычной сборки и стенда. [Результаты S](../../tests/evaluation/reports/S.md) разделяют проверки имитаций и реальных страниц. DeepSeek остаётся UNVERIFIED из-за CAPTCHA.

## T · Каскад локальных моделей для коммерческих сведений

База d8f194f642c88d77cf86f8421efafaf5e52614e0 после S00. Отдельные worktree lovconf-Txx и ветки codex/ensemble-Txx. D15. Контракты A01 сохранены.

| ID | Владелец | После | Зона записи | Статус |
|---|---|---|---|---|
| T01 | train_ru | 377a436 | tools/business/data/ru.ts | MERGED · 519a7ee |
| T02 | train_en | 377a436 | tools/business/data/en.ts | MERGED · 638d1fc |
| T03 | blind_t | 377a436 | tests/evaluation/enterprise/ | MERGED · 22155f3 |
| T00 | coordinator | S00, затем T01–03 и T05–07 | обучение, локальная модель, интеграция, оценка и сборка | MERGED · 93c500a |
| T04 | review_t | T00 | независимое ревью без записи | REVIEW · ef2e957, 93c500a |
| T05 | routine_t | ef2e957 | tools/business/data/ordinary.ts | MERGED · 7a019cc |
| T06 | additional_ru | ef2e957 | tools/business/data/additional.ts | MERGED · 4bcc1db |
| T07 | final_blind | ef2e957 | tests/evaluation/review-split/ | MERGED · 6dd51e8 |

Первичная модель не прошла проверку Q01. Для следующей версии добавлены независимые данные для обучения и калибровки T05–06. T07 впервые проверен после фиксации итоговой модели. Ревью T04 выявило пропуск строки после заголовка и неполное скрытие названия на границе окна. Оба дефекта исправлены и перепроверены.

Прошли lint, typecheck, проверка типов браузерных тестов и тренера, 490 тестов Vitest, валидация корпуса, две сборки, 36 браузерных проверок с моделью и 63 проверки обычной сборки и стенда. Тренер воспроизвёл те же веса и порог. [Результаты T](../../tests/evaluation/reports/T.md) включают первичный результат, сравнение с правилами, независимую проверку и измерения задержки.

## U · Семантическая проверка русского текста

База e80dc0171de5162a9ca09ff13e8e911762079824 после T00. Рабочие деревья lovconf-Uxx, ветки codex/semantic-Uxx. Контракты A01 сохранены, решение D16.

| ID | Владелец | После | Зона записи | Статус |
|---|---|---|---|---|
| U01 | encoder_u | D16 | tools/rubert/engine/, apps/extension/src/newmean/semantic/encoder/, apps/extension/ner-assets/rubert/ | MERGED · 197893b |
| U02 | tokenizer_u | D16 | tools/rubert/tokenizer/, apps/extension/src/newmean/semantic/tokenizer/ | MERGED · 2b19ae7 |
| U03 | blind_u | T00 | tests/evaluation/semantic-ru/ | MERGED · 6f09492 |
| U00 | coordinator | D16, U01–03 | обучение, пороги, транспорт, интеграция, оценка и сборка | DONE · 8626b8b, 4ff2300, 5a5914a, f375245 |
| U04 | review_u | U00 | ревью без записи | REVIEW · 8626b8b, 4ff2300 |
| U05 | audit_ru | D16, 8626b8b | tests/evaluation/semantic-audit/ независимый финальный контроль | MERGED · 12cfb34 |

U04 выявило избыточную маршрутизацию, отсутствие предела вычислений и повторное использование пропусков. Исправления проверены регрессионными тестами. На U05 обнаружено 31 из 40 раскрытий вместо 26, ложных тревог осталось 2 из 40. [Сравнение с предыдущими наборами, ограничения и скорость](../../tests/evaluation/reports/U.md).

Прошли lint, typecheck, проверка типов тренера и браузерных тестов, 512 тестов Vitest, валидация корпуса, две сборки, 39 браузерных проверок с моделями и 63 проверки обычной сборки и стенда. Повторное обучение дало идентичные веса. Реальные чаты в этой серии не проверялись.
