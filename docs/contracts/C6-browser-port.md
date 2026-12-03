# C6. Browser port — `apps/extension/src/ports.ts`

```ts
export interface Snapshot { readonly text: string; readonly revision: number; }
export interface Adapter {
  readonly provider: ProviderId;
  isReady(): boolean;
  read(): Result<Snapshot>;
  bind(onAttempt: () => void, onInvalidate: () => void): () => void;
  replace(expected: Snapshot, text: string): Result<Snapshot>;
  commit(expected: Snapshot): Result<'DISPATCHED'>;
}
```

Контракт: bind отменяет распознанную попытку синхронно до вызова onAttempt (capture, подходящий cancelable event); если путь не может быть остановлен, не заявлять READY. Invalidation при любом наблюдаемом изменении composer/route/DOM readiness; revision монотонна в рамках instance, при замене instance gate уничтожает старое состояние. `read` проверяет однозначность composer, `commit` и `replace` непосредственно перед действием сверяют revision и точное равенство text; commit не отправляет в сеть сам, вызывает известный штатный путь ровно один раз с scoped reentrancy guard (без глобального отключения контроля). `replace` читает обратно и проверяет точный новый текст, не инициирует submit; при ошибке не вызывать commit, сообщить пользователю проверить поле. `DISPATCHED` — событие инициировано, не подтверждение получения. Unbind идемпотентен. У каждого провайдера `createAdapter(): Adapter`; окружение/DOM может быть инжектируемо через внутренний constructor/test helper. Селекторы не фиксировать без проверки реального UI; локальные fixtures не доказательство совместимости.
