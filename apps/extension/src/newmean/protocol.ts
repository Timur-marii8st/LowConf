import type { Kind } from '@lovconf/contracts';
import type { Label } from './vendor/types';

// Private to the opt-in manual checker. No change to Kind, policy, gate or audit.
export type Category = Kind | Label;
export interface Hit {
  readonly start: number;
  readonly end: number;
  readonly category: Category;
  readonly source: 'model' | 'rule';
}
export type ScanReply = { ok: true; hits: readonly Hit[] } | { ok: false };
