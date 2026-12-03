import type { Action, AuditEvent, FailureCode, Kind, ProviderId, Result } from '@lovconf/contracts';

export { parseAuditEvent } from '@lovconf/contracts';
export type { AuditEvent, AuditOutcome } from '@lovconf/contracts';

export interface Snapshot {
  readonly text: string;
  readonly revision: number;
}

export interface Adapter {
  readonly provider: ProviderId;
  isReady(): boolean;
  read(): Result<Snapshot>;
  bind(onAttempt: () => void, onInvalidate: () => void): () => void;
  replace(expected: Snapshot, text: string): Result<Snapshot>;
  commit(expected: Snapshot): Result<'DISPATCHED'>;
}

export type CreateAdapter = () => Adapter;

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

export type CreateUI = () => GateUI;

export interface AuditSink {
  record(event: AuditEvent): Promise<void>;
}

export type CreateAuditSink = () => AuditSink;
