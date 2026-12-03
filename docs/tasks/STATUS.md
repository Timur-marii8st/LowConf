# Текущий статус задач

Единственный писатель — координатор. READY только после проверки зависимостей и базового SHA.

| ID | State | Owner | Base SHA | Commit | Checks / blocker |
|---|---|---|---|---|---|
| A00 | MERGED | coordinator | d7154b4 | 5e67195 | Независимое ревью; frozen install / lint / typecheck / test (0 тестов) / build; MV3 без разрешений, service worker запустился в Chromium 158 |
| A01 | MERGED | a01_contracts | 07d0fa2 | 81acfd8 | Freeze `c10ecb6`; независимое ревью; lint / typecheck / 52 теста / build |
| A02 | MERGED | a02_detection, a02_boundary_fix | c10ecb6 | ce49ba0 | Независимое ревью и регрессии, 76 тестов, typecheck |
| A03 | MERGED | a03_policy | c10ecb6 | 90e6694 | Независимое ревью, 32 теста, typecheck |
| A04 | MERGED | a04_sanitizer | c10ecb6 | 56b9305 | Независимое ревью, 21 тест, typecheck |
| A05 | CHANGES_REQUESTED | a05_native_submit | af92195 | 39b14c2 | A12 Chromium: нативный requestSubmit не доходит до sink |
| A06 | CHANGES_REQUESTED | a06_native_submit | af92195 | 57a8893 | A12 Chromium: нативный requestSubmit потерян, повтор неизменённого draft |
| A07 | MERGED | a07_ui, a07_consent_fix | c10ecb6 | 297513d | Независимое ревью и регрессия, 7 тестов, typecheck |
| A08 | MERGED | a08_audit | c10ecb6 | a0b4794 | Независимое ревью, 7 тестов, typecheck |
| A09 | MERGED | a09_qa | c10ecb6 | dbc24b0 | Независимое ревью, 7 smoke в Chromium, frozen test v1: 28 записей |
| A10 | MERGED | a10_pipeline | 3a128d2 | 842e831 | Независимое ревью, 18 тестов, typecheck |
| A11 | MERGED | a11_gate | 17451d0 | 88dd138 | Два независимых ревью и регрессии, 87 тестов расширения, live DEGRADED |
| A12 | CLAIMED | a12_hardening | 0a849de | — | `agent/A12-hardening`, `/home/timur/lovconf-A12` |
