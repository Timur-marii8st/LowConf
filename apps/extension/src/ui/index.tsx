import { createRef, useId, useRef } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

import type { DialogModel, GateUI, UserChoice } from '../ports';
import { categoryLabels, dialogCopy, failureDescriptions, statusLabels } from './copy';
import styles from './styles.css?inline';

type GateStatus = Parameters<GateUI['setStatus']>[0];
type Choose = (choice: UserChoice) => void;

interface DialogProps {
  readonly business: boolean;
  readonly model: DialogModel;
  readonly status: GateStatus | undefined;
  readonly dialogRef: RefObject<HTMLDialogElement | null>;
  readonly cancelRef: RefObject<HTMLButtonElement | null>;
  readonly choose: Choose;
}

function WarningDialog({ model, business, status, dialogRef, cancelRef, choose }: DialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const proceedRef = useRef<HTMLButtonElement>(null);
  const { title, description, cancelLabel, proceed } = dialogCopy[model.action];
  const modelWarning = import.meta.env.LOVCONF_NER_ENABLED === true &&
    model.action === 'WARN' && model.categories.length === 0;
  const message = business
    ? 'В тексте могут быть коммерческие секреты. Проверьте их и другие чувствительные данные перед отправкой.'
    : modelWarning
    ? 'Локальная модель заметила возможные чувствительные данные. Проверьте текст перед подтверждением отправки.'
    : description;
  const degraded = status === 'DEGRADED';

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      choose('CANCEL');
    }
    if (event.key === 'Tab') {
      const first = cancelRef.current;
      const last = proceedRef.current ?? first;
      const boundary = event.shiftKey ? first : last;
      if (event.target === boundary) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        choose('CANCEL');
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <div id={descriptionId}>
        {degraded && <p className="degraded">{statusLabels.DEGRADED}</p>}
        <p>{model.failureCode ? failureDescriptions[model.failureCode] : message}</p>
      </div>
      {model.categories.length > 0 && (
        <ul aria-label="Категории обнаруженных данных">
          {model.categories.map(({ kind, count }, index) => (
            <li key={`${kind}-${index}`}>{categoryLabels[kind]} <span className="count">{count}</span></li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button ref={cancelRef} type="button" onClick={() => choose('CANCEL')}>{cancelLabel}</button>
        {proceed && (
          <button
            ref={proceedRef}
            className="primary"
            type="button"
            onClick={(event) => {
              if (event.nativeEvent.isTrusted) choose(proceed.choice);
            }}
          >
            {proceed.label}
          </button>
        )}
      </div>
    </dialog>
  );
}

function focusedElement(): HTMLElement | undefined {
  let element = document.activeElement;
  while (element?.shadowRoot?.activeElement) {
    element = element.shadowRoot.activeElement;
  }
  return element instanceof HTMLElement ? element : undefined;
}

function mount(): Root {
  const host = document.createElement('lovconf-gate');
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  shadow.adoptedStyleSheets = [sheet];

  const container = document.createElement('div');
  container.className = 'surface';
  container.lang = 'ru';
  container.dir = 'ltr';
  shadow.append(container);
  document.documentElement.append(host);
  return createRoot(container);
}

interface ActiveDialog {
  readonly business: boolean;
  readonly model: DialogModel;
  readonly onChoice: Choose;
}

export const createUI = (): GateUI & { showBusiness?: GateUI['show'] } => {
  const dialogRef = createRef<HTMLDialogElement>();
  const cancelRef = createRef<HTMLButtonElement>();
  let root: Root | undefined;
  let active: ActiveDialog | undefined;
  let status: GateStatus | undefined;
  let previousFocus: HTMLElement | undefined;

  function close(): void {
    if (!active) return;

    active = undefined;
    const restoreFocus = previousFocus;
    previousFocus = undefined;
    dialogRef.current?.close();
    if (restoreFocus?.isConnected && focusedElement() !== restoreFocus) {
      restoreFocus.focus({ preventScroll: true });
    }
    if (root) render();
  }

  function render(): void {
    if (!document.documentElement) {
      document.addEventListener('DOMContentLoaded', render, { once: true });
      return;
    }

    const view = (root ??= mount());
    const current = active;
    flushSync(() => view.render(
      <>
        {status && (
          <div
            className={status === 'DEGRADED' ? 'status degraded' : 'status'}
            role="status"
            aria-label="Статус проверки ЛовКонф"
          >
            {statusLabels[status]}
          </div>
        )}
        {current && (
          <WarningDialog
            model={current.model}
            business={current.business}
            status={status}
            dialogRef={dialogRef}
            cancelRef={cancelRef}
            choose={(choice) => {
              if (active !== current) return;
              close();
              current.onChoice(choice);
            }}
          />
        )}
      </>,
    ));

    const dialog = dialogRef.current;
    if (current && dialog && !dialog.open) {
      previousFocus = focusedElement();
      dialog.showModal();
      cancelRef.current?.focus();
    }
  }

  function show({ action, categories, failureCode }: DialogModel, onChoice: Choose, business = false) {
    close();
    active = {
      model: {
        action,
        categories: categories.map(({ kind, count }) => ({ kind, count })),
        ...(failureCode && { failureCode }),
      },
      business: business && action === 'WARN',
      onChoice,
    };
    render();
  }

  return {
    show,
    ...(import.meta.env.LOVCONF_NER_ENABLED === true && {
      showBusiness: (model: DialogModel, onChoice: Choose) => show(model, onChoice, true),
    }),
    close,
    setStatus(nextStatus) {
      status = nextStatus;
      render();
    },
  };
};
