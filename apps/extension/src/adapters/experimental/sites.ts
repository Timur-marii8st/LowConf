import type { ProviderId } from '@lovconf/contracts';
import type { Adapter } from '../../ports';

// D13. These sites are outside the versioned audit contract.
export const sites = {
  deepseek: 'https://chat.deepseek.com',
  grok: 'https://grok.com',
  qwen: 'https://chat.qwen.ai',
} as const;

export type Site = ProviderId | keyof typeof sites;
export type SiteAdapter<P extends Site = Site> = Omit<Adapter, 'provider'> & { readonly provider: P };
