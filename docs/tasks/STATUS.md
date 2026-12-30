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
