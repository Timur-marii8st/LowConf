# Текущий статус задач

Единственный писатель — координатор. READY только после проверки зависимостей и базового SHA.

| ID | State | Owner | Base SHA | Commit | Checks / blocker |
|---|---|---|---|---|---|
| A00 | MERGED | coordinator | d7154b4 | 5e67195 | Независимое ревью; frozen install / lint / typecheck / test (0 тестов) / build; MV3 без разрешений, service worker запустился в Chromium 158 |
| A01 | MERGED | a01_contracts | 07d0fa2 | 81acfd8 | Freeze `c10ecb6`; независимое ревью; lint / typecheck / 52 теста / build |
| A02 | MERGED | a02_detection, a02_boundary_fix | c10ecb6 | ce49ba0 | Независимое ревью и регрессии, 76 тестов, typecheck |
| A03 | MERGED | a03_policy | c10ecb6 | 90e6694 | Независимое ревью, 32 теста, typecheck |
| A04 | MERGED | a04_sanitizer | c10ecb6 | 56b9305 | Независимое ревью, 21 тест, typecheck |
| A05 | MERGED | a05_chatgpt, a05_replay_fix | c10ecb6 | 39b14c2 | Независимое ревью и регрессии, 19 тестов, live UNVERIFIED |
| A06 | MERGED | a06_claude, a06_stale_fix | c10ecb6 | 57a8893 | Независимое ревью и регрессии, 24 теста, live UNVERIFIED |
| A07 | CLAIMED | a07_ui | c10ecb6 | — | `agent/A07-ui`, `/home/timur/lovconf-A07` |
| A08 | CLAIMED | a08_audit | c10ecb6 | — | `agent/A08-audit`, `/home/timur/lovconf-A08` |
| A09 | CLAIMED | a09_qa | c10ecb6 | — | `agent/A09-qa`, `/home/timur/lovconf-A09` |
| A10 | MERGED | a10_pipeline | 3a128d2 | 842e831 | Независимое ревью, 18 тестов, typecheck |
| A11 | TODO | — | — | — | — |
| A12 | TODO | — | — | — | — |
