# Текущий статус задач

Единственный писатель — координатор. READY только после проверки зависимостей и базового SHA.

| ID | State | Owner | Base SHA | Commit | Checks / blocker |
|---|---|---|---|---|---|
| A00 | MERGED | coordinator | d7154b4 | 5e67195 | Независимое ревью; frozen install / lint / typecheck / test (0 тестов) / build; MV3 без разрешений, service worker запустился в Chromium 158 |
| A01 | MERGED | a01_contracts | 07d0fa2 | 81acfd8 | Freeze `c10ecb6`; независимое ревью; lint / typecheck / 52 теста / build |
| A02 | MERGED | a02_detection, a02_boundary_fix | c10ecb6 | ce49ba0 | Независимое ревью и регрессии, 76 тестов, typecheck |
| A03 | MERGED | a03_policy | c10ecb6 | 90e6694 | Независимое ревью, 32 теста, typecheck |
| A04 | MERGED | a04_sanitizer | c10ecb6 | 56b9305 | Независимое ревью, 21 тест, typecheck |
| A05 | CHANGES_REQUESTED | a05_chatgpt | c10ecb6 | 2fd0b77 | Ревью: подтверждение replay submit, ограничение replay кандидата |
| A06 | CHANGES_REQUESTED | a06_claude | c10ecb6 | 1b29fb2 | Ревью: инвалидация при временно неоднозначном DOM |
| A07 | READY | — | c10ecb6 | — | Ожидает свободного исполнителя |
| A08 | READY | — | c10ecb6 | — | Ожидает свободного исполнителя |
| A09 | CLAIMED | a09_qa | c10ecb6 | — | `agent/A09-qa`, `/home/timur/lovconf-A09` |
| A10 | CLAIMED | a10_pipeline | 3a128d2 | — | `agent/A10-pipeline`, `/home/timur/lovconf-A10` |
| A11 | TODO | — | — | — | — |
| A12 | TODO | — | — | — | — |
