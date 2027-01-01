import type { Site, SiteAdapter } from './sites';
import { createDomAdapter } from './adapter';

export function createExperimentalAdapter<P extends Site>(provider: P): SiteAdapter<P> {
  return createDomAdapter(provider, event =>
    event.isTrusted && (event.type !== 'submit' || navigator.userActivation?.isActive === true));
}
