import type { Policy } from '@lovconf/contracts';
import type { AuditSettings } from '../audit';

export const policyPort = 'lovconf.policy';

export type SettingsRequest =
  | { readonly type: 'READ_SETTINGS' }
  | { readonly type: 'SAVE_POLICY'; readonly rules: Policy['rules'] }
  | { readonly type: 'SET_AUDIT'; readonly enabled: boolean }
  | { readonly type: 'CLEAR_AUDIT' };

export interface SettingsState {
  readonly policy: Policy | null;
  readonly audit: AuditSettings | null;
}

export type PolicyMessage =
  | { readonly type: 'POLICY'; readonly policy: Policy | null }
  | { readonly type: 'SUSPEND'; readonly revision: string };

export function hasFields(input: unknown, ...fields: string[]): input is Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Reflect.ownKeys(input).length !== fields.length) return false;
  return fields.every((field) => {
    const descriptor = Object.getOwnPropertyDescriptor(input, field);
    return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
  });
}
