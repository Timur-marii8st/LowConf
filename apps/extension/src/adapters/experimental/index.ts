import type { Adapter } from '../../ports';
import { createDomAdapter } from './adapter';

export function createExperimentalAdapter(provider: 'chatgpt' | 'claude'): Adapter {
  return createDomAdapter(provider, event =>
    event.isTrusted && (event.type !== 'submit' || navigator.userActivation?.isActive === true));
}
