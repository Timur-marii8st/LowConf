import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_TEXT_LENGTH } from '@lovconf/contracts';
import type { ScanReply } from '../protocol';
import { labels, mask, summarize, type Results } from './results';
import './panel.css';

const messages = {
  idle: '',
  busy: 'Проверяем текст на устройстве…',
  limit: 'Текст превышает лимит. Разделите его на части и проверьте каждую отдельно.',
  error: 'Не удалось проверить текст. Повторите попытку или проверьте его вручную.',
  empty: 'Совпадений не найдено. Проверьте текст вручную.',
  found: 'Найденные данные',
  masked: 'Замены внесены в поле. Проверьте текст ещё раз.',
};
type Status = { state: Exclude<keyof typeof messages, 'found'> } | ({ state: 'found' } & Results);

export function CheckPanel() {
  // Keep the draft in the textarea value only, never its defaultValue or children.
  const editor = useRef<HTMLTextAreaElement>(null);
  const snapshot = useRef<string | null>(null);
  const running = useRef<{ worker: Worker; timer: number } | null>(null);
  const [length, setLength] = useState(0);
  const [status, setStatus] = useState<Status>({ state: 'idle' });

  const stop = useCallback(() => {
    const job = running.current;
    if (!job) return;
    running.current = null;
    window.clearTimeout(job.timer);
    job.worker.terminate();
  }, []);

  const changed = useCallback((text: string, state: 'idle' | 'masked' = 'idle') => {
    stop();
    snapshot.current = null;
    setLength(text.length);
    setStatus({ state: text.length > MAX_TEXT_LENGTH ? 'limit' : state });
  }, [stop]);

  useEffect(() => {
    const field = editor.current;
    function leave() {
      if (field) field.value = '';
      changed('');
    }
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      if (field) field.value = '';
      stop();
      snapshot.current = null;
    };
  }, [changed, stop]);

  function check() {
    const text = editor.current?.value ?? '';
    changed(text);
    if (!text.length || text.length > MAX_TEXT_LENGTH) return;
    setStatus({ state: 'busy' });
    try {
      const worker = new Worker(new URL('../engine/scan.worker.ts', import.meta.url), { type: 'module' });
      function finish(reply: ScanReply) {
        if (running.current?.worker !== worker) return;
        stop();
        const current = editor.current?.value ?? '';
        if (current !== text) return changed(current);
        const results = summarize(text, reply);
        if (!results) setStatus({ state: 'error' });
        else if (!results.ranges.length) setStatus({ state: 'empty' });
        else {
          snapshot.current = text;
          setStatus({ state: 'found', ...results });
        }
      }
      const fail = () => finish({ ok: false });
      running.current = { worker, timer: window.setTimeout(fail, 120_000) };
      worker.onerror = (event) => {
        event.preventDefault();
        fail();
      };
      worker.onmessageerror = fail;
      worker.onmessage = (event: MessageEvent<ScanReply>) => finish(event.data);
      worker.postMessage(text);
    } catch {
      stop();
      setStatus({ state: 'error' });
    }
  }

  function replace(clear: boolean) {
    const field = editor.current;
    if (!field) return;
    if (clear) field.value = '';
    else {
      if (status.state !== 'found' || field.value !== snapshot.current) return changed(field.value);
      field.value = mask(field.value, status.ranges);
    }
    changed(field.value, clear ? 'idle' : 'masked');
    field.focus();
  }

  return (
    <form className="check-panel" data-testid="check-panel" autoComplete="off"
      aria-labelledby="check-title" onSubmit={(event) => event.preventDefault()}>
      <header>
        <h2 id="check-title">Ручная проверка</h2>
        <span>NewMean Medium</span>
      </header>
      <p id="check-help">ЛовКонф проверяет текст на этом устройстве, без отправки и сохранения.
        Модель может пропустить данные.</p>
      <div className="check-label">
        <label htmlFor="check-text">Текст для проверки</label>
        <span>{length.toLocaleString('ru-RU')} / {MAX_TEXT_LENGTH.toLocaleString('ru-RU')}</span>
      </div>
      <textarea id="check-text" ref={editor} rows={5} autoComplete="off" spellCheck={false}
        autoCapitalize="off" autoCorrect="off" translate="no" placeholder="Введите или вставьте текст"
        aria-invalid={status.state === 'limit'} aria-describedby="check-help check-result"
        onInput={(event) => changed(event.currentTarget.value)} />
      <div className="check-actions">
        <button type="button" className="check-primary" onClick={check}
          disabled={!length || status.state === 'busy' || status.state === 'limit'}>Проверить текст</button>
        <button type="button" disabled={!length} onClick={() => replace(true)}>Очистить</button>
      </div>
      <div id="check-result" role="status" data-state={status.state}>
        {messages[status.state]}
        {status.state === 'found' && (
          <>
            <ul>
              {[...status.counts].map(([category, count]) => (
                <li key={category} data-category={category}>{labels[category]} <strong>{count}</strong></li>
              ))}
            </ul>
            <p>При скрытии найденные фрагменты заменятся на [СКРЫТО] прямо в поле.</p>
          </>
        )}
      </div>
      {status.state === 'found' && (
        <button type="button" className="check-primary" onClick={() => replace(false)}>Скрыть найденное</button>
      )}
    </form>
  );
}
