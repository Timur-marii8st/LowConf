import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import type { Action, Kind, Policy } from '@lovconf/contracts';
import { DEFAULT_POLICY } from '@lovconf/policy';
import type { AuditOutcome } from '../../src/ports';
import type { SettingsRequest, SettingsState } from '../../src/gate/protocol';
import { categoryLabels } from '../../src/ui/copy';
import './styles.css';

// The normal build removes this branch, including the worker and its dependencies.
const ManualCheck = import.meta.env.LOVCONF_NER_ENABLED === true
  ? lazy(() => import('../../src/newmean/panel/CheckPanel')
      .then(({ CheckPanel }) => ({ default: CheckPanel }))
      .catch(() => ({ default: () => <p role="alert">Ручная проверка недоступна.</p> })))
  : null;

const kinds = Object.keys(DEFAULT_POLICY.rules) as Kind[];
const actionLabels: Readonly<Record<Action, string>> = {
  ALLOW: 'Разрешать',
  WARN: 'Запрашивать подтверждение',
  MASK: 'Предлагать замену',
  BLOCK: 'Блокировать',
};
const outcomeLabels: Readonly<Record<AuditOutcome, string>> = {
  ALLOWED: 'Разрешённые попытки',
  WARN_CONFIRMED: 'Подтверждённые предупреждения',
  MASK_APPLIED: 'Применённые замены',
  BLOCKED: 'Заблокированные попытки',
  CANCELLED: 'Отменённые действия',
  CHECK_FAILED: 'Ошибки проверки',
  DISPATCH_FAILED: 'Ошибки отправки',
};
const outcomes = Object.keys(outcomeLabels) as AuditOutcome[];

async function request(message: SettingsRequest): Promise<SettingsState | null> {
  try {
    const response = await browser.runtime.sendMessage(message) as SettingsState | null | undefined;
    return response ?? null;
  } catch {
    return null;
  }
}

function Settings() {
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [rules, setRules] = useState<Policy['rules']>(DEFAULT_POLICY.rules);
  const [busy, setBusy] = useState(true);
  const [pendingAudit, setPendingAudit] = useState<boolean>();
  const [notice, setNotice] = useState('');

  async function update(message: SettingsRequest, success = ''): Promise<void> {
    setBusy(true);
    if (message.type === 'SET_AUDIT') setPendingAudit(message.enabled);
    setNotice('');
    const result = await request(message);
    if (result) {
      setSettings(result);
      if (!settings || message.type === 'SAVE_POLICY') {
        setRules(result.policy?.rules ?? DEFAULT_POLICY.rules);
      }
      setNotice(success);
    } else {
      setNotice('Не удалось выполнить операцию. Повторите попытку.');
    }
    setPendingAudit(undefined);
    setBusy(false);
  }

  useEffect(() => { void update({ type: 'READ_SETTINGS' }); }, []);
  const audit = settings?.audit;

  return (
    <main>
      <h1>Настройки ЛовКонф</h1>
      {ManualCheck && (
        <Suspense fallback={<p>Загрузка панели проверки…</p>}>
          <ManualCheck />
        </Suspense>
      )}
      <p role="status">{busy ? 'Чтение или сохранение настроек…' : notice}</p>
      {!busy && !settings && (
        <button type="button" onClick={() => void update({ type: 'READ_SETTINGS' })}>Прочитать настройки</button>
      )}
      {settings && (
        <>
          <form onSubmit={(event) => {
            event.preventDefault();
            void update({ type: 'SAVE_POLICY', rules }, 'Правила сохранены.');
          }}>
            <fieldset disabled={busy}>
              <legend>Правила проверки</legend>
              {settings.policy === null && (
                <p>Сохранённые правила недоступны. Выберите нужные действия и сохраните правила, чтобы возобновить проверку.</p>
              )}
              {kinds.map((kind) => (
                <label key={kind} className="rule">
                  <span>{categoryLabels[kind]}</span>
                  <select value={rules[kind]} onChange={(event) => {
                    const action = event.currentTarget.value as Action;
                    setRules((previous) => ({ ...previous, [kind]: action }));
                  }}>
                    {Object.entries(actionLabels).map(([action, label]) => (
                      <option key={action} value={action}>{label}</option>
                    ))}
                  </select>
                </label>
              ))}
              <button type="submit">Сохранить правила</button>
            </fieldset>
          </form>
          <fieldset disabled={busy}>
            <legend>Локальный журнал</legend>
            <p>Журнал хранит только счётчики решений и категорий на этом устройстве.</p>
            {audit ? (
              <label>
                <input type="checkbox" checked={pendingAudit ?? audit.enabled} onChange={(event) => {
                  void update({ type: 'SET_AUDIT', enabled: event.currentTarget.checked }, 'Настройка журнала сохранена.');
                }} />
                Вести журнал
              </label>
            ) : <p>Не удалось прочитать журнал. Очистите его, чтобы сбросить локальные счётчики.</p>}
            {audit && (
              <>
                <table>
                  <caption>Результаты проверки</caption>
                  <thead><tr><th scope="col">Результат</th><th scope="col">ChatGPT</th><th scope="col">Claude</th></tr></thead>
                  <tbody>
                    {outcomes.map((outcome) => (
                      <tr key={outcome}>
                        <th scope="row">{outcomeLabels[outcome]}</th>
                        <td>{audit.aggregates.outcomes.chatgpt[outcome]}</td>
                        <td>{audit.aggregates.outcomes.claude[outcome]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <table>
                  <caption>Категории обнаруженных данных</caption>
                  <tbody>
                    {kinds.map((kind) => (
                      <tr key={kind}><th scope="row">{categoryLabels[kind]}</th><td>{audit.aggregates.categories[kind]}</td></tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            <div className="actions">
              <button type="button" onClick={() => {
                void update({ type: 'CLEAR_AUDIT' }, 'Счётчики очищены.');
              }}>Очистить счётчики</button>
              {audit && <button type="button" onClick={() => void update({ type: 'READ_SETTINGS' })}>Обновить счётчики</button>}
            </div>
          </fieldset>
        </>
      )}
    </main>
  );
}

const container = document.getElementById('root');
if (container) createRoot(container).render(<Settings />);
