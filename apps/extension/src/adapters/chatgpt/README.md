# Адаптер ChatGPT

**UNVERIFIED для chatgpt.com.** `createAdapter()` сообщает о недоступности адаптера. Для включения боевого профиля нужно подтвердить актуальный DOM, последовательность событий отправки и отсутствие передачи текста до перехвата на разрешённой ручной проверке.

## Синтетическая форма

`createChatGptAdapterForDocument(document)` подключается к тестовому DOM. После `bind` документ должен содержать один `form[data-lovconf-chatgpt-fixture]`, один `textarea[data-lovconf-chatgpt-composer]` и один `button[type="submit"][data-lovconf-chatgpt-send]`. Поле и кнопка находятся внутри формы и принадлежат ей. Поле доступно для редактирования, кнопка включена.

```html
<form data-lovconf-chatgpt-fixture>
  <textarea data-lovconf-chatgpt-composer></textarea>
  <button type="submit" data-lovconf-chatgpt-send>Отправить</button>
</form>
```

- Capture в `window` синхронно отменяет `click` по кнопке или её потомку, `keydown` Enter в поле и `submit` формы. Обработчик тестового провайдера записывает отправку в `submit`. Форма предполагает, что редактор обрабатывает Shift+Enter и IME без отправки. Повтор удерживаемого Enter отменяется без запуска проверки.
- `commit` принимает актуальный snapshot после перехваченной попытки и запускает один синтетический `click` на выбранной кнопке. Guard пропускает конкретный `click` и один связанный `submit` с этой кнопкой. `DISPATCHED` подтверждает запуск события. Повторный commit этой revision отклоняется.
- `replace` обновляет значение `textarea` через штатный setter, отправляет `input` и проверяет точное значение после обработчиков. Для отправки результата нужна новая попытка пользователя.
- Изменения текста и элементов формы инвалидируют snapshot. Переход отслеживается через `currententrychange` при наличии Navigation API, `popstate`, `hashchange` и проверку URL перед операциями. `unbind` снимает слушатели и отключает наблюдатель.
