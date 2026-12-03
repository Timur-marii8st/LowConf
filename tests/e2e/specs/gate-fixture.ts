import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { build } from 'vite';
import type { AuditEvent } from '../../../apps/extension/src/ports';
import { fixtureOrigin } from '../fixture-harness';

declare global {
  interface Window {
    readonly lovconfTestGate: {
      setPolicy(policy: unknown): void;
      dispose(): void;
      events(): AuditEvent[];
    };
  }
}

export const providers = ['chatgpt', 'claude'] as const;
export type Provider = (typeof providers)[number];
export const readyLabel = 'ЛовКонф готов к проверке';
export const degradedLabel = 'ЛовКонф: проверка отправки недоступна';

let bundle: Promise<string> | undefined;

async function buildFixtureGate(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    oxc: { jsx: { runtime: 'automatic' } },
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      lib: {
        entry: fileURLToPath(new URL('./gate-fixture-entry.ts', import.meta.url)),
        formats: ['iife'],
        name: 'LovConfFixtureGate',
      },
      write: false,
    },
  });
  const [output] = Array.isArray(result) ? result : [result];
  if (!('output' in output)) throw new Error('Expected bundled JS from Vite');
  const chunks = output.output.filter((item) => item.type === 'chunk');
  if (chunks.length !== 1) throw new Error('Expected a single fixture JS bundle');
  return chunks[0].code;
}

export async function openFixtureGate(page: Page, provider: Provider) {
  bundle ??= buildFixtureGate();
  await page.goto(`${fixtureOrigin}/${provider}`);
  await page.addScriptTag({ content: await bundle });
}
