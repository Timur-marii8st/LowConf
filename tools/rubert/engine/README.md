# RuBERT-tiny2 для локальной сборки

Замороженная модель [cointegrated/rubert-tiny2](https://huggingface.co/cointegrated/rubert-tiny2/tree/e8ed3b0c8bbf4fb6984c3de043bf7d2f4e5969ae), MIT по карточке модели.
Сборка работает с локальной копией `model.safetensors`. Скрипт проверяет SHA-256 исходных весов до чтения тензоров.
Для воспроизведения использовались Clang и wasm-ld 23.1.7, NumPy 2.5.5, GNU base64 и Node 24.
Из корня репозитория выполните команды, указав путь к файлу в переменной `MODEL`.

```sh
python tools/rubert/engine/pack.py "$MODEL"
sh tools/rubert/engine/build.sh
OPENBLAS_NUM_THREADS=1 python -B tools/rubert/engine/check.py "$MODEL"
pnpm --filter @lovconf/extension test src/newmean/semantic/encoder
```

- `pack.py` сохраняет `apps/extension/ner-assets/rubert/encoder.bin` в порядке полей структуры `Packed` (little-endian). Матрицы словаря и линейных слоёв используют симметричное int8-квантование с масштабом FP32 для каждой строки. Остальные параметры сохраняются в FP32. Файл содержит первые 128 позиций и сегмент 0. SHA-256 результата `7070fcafc822e35a5f76b843bc5be051d8ececd93b2eb9b86eb9c9ac12f4ffa6`.
- `build.sh` встраивает SIMD-модуль в `wasm.ts`. При инициализации C-код распаковывает линейные слои один раз. Размеры матриц фиксированы. Входом служит единственное окно длиной 3–128 без дополнения с CLS и SEP. Перед вызовом `createEncoder` загрузчик проверяет SHA-256 файла. Вызывающий код очищает вход и копию нормализованного CLS после классификации.
- `check.py` проверяет полный проход на девяти синтетических последовательностях. Эталон NumPy использует все запросы последнего слоя и точный GELU через erf. Для каждого окна сравнивается косинус с исходными весами (> 0,99) и максимальное отклонение от эталона с квантованными весами (< 0,00001).
