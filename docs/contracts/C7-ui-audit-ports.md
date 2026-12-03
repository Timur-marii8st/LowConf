# C7. UI + audit ports — `apps/extension/src/ports.ts`

```ts
export type UserChoice = 'CONFIRM_WARN' | 'APPLY_MASK' | 'CANCEL';
export interface DialogModel {
  readonly action: Exclude<Action, 'ALLOW'>;
  readonly categories: readonly { kind: Kind; count: number }[];
  readonly failureCode?: FailureCode;
}
export interface GateUI {
  show(model: DialogModel, onChoice: (choice: UserChoice) => void): void;
  close(): void;
  setStatus(status: 'READY' | 'DEGRADED' | 'CHECKING'): void;
}
export type AuditOutcome = 'ALLOWED' | 'WARN_CONFIRMED' | 'MASK_APPLIED'
  | 'BLOCKED' | 'CANCELLED' | 'CHECK_FAILED' | 'DISPATCH_FAILED';
export interface AuditEvent {
  readonly provider: ProviderId;
  readonly outcome: AuditOutcome;
  readonly categories: readonly Kind[];
}
export interface AuditSink { record(event: AuditEvent): Promise<void>; }
```

В A01 зафиксировать `createUI(): GateUI`, `createAuditSink(): AuditSink` как публичные exports соответствующих папок (конфигурация/инициализация инъекцией допускается по согласованию с A11). UI отображает только enum/count и локализованные статические сообщения; блокировка — без кнопки подтверждения. Не показывать секреты в новом DOM, диалог не хранит текст. MASK предпросмотр в исходном composer, без автоотправки. OnChoice не доверять сам по себе: gate валидирует состояние и допустимость выбора. Audit принимает только strict DTO, дедуплицирует categories, сохраняет локальные агрегаты счётчиков по provider/outcome/category без ID запроса, text, span, URL, timestamp на событие, session ID и fingerprint; OFF default, явное включение через доверенную конфигурацию. Ошибка audit не меняет policy и не приводит к автоматической отправке. Не трактовать ALLOWED как доказанную доставку — только решение и успешный guarded dispatch.
