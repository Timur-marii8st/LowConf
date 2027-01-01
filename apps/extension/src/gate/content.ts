import { browser, type Browser } from 'wxt/browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { createAuditSink } from '../audit';
import type { SiteAdapter } from '../adapters/experimental/sites';
import { createUI } from '../ui';
import { startGate, type GateOptions } from './index';
import { hasFields, policyPort } from './protocol';

export function startContent(ctx: ContentScriptContext, adapter: SiteAdapter, screen?: GateOptions['screen']): void {
  const gate = startGate({
    adapter,
    ...(screen && { screen }),
    ui: createUI(),
    audit: createAuditSink(async (event) => {
      await browser.runtime.sendMessage({ type: 'AUDIT', event });
    }),
  });
  let port: Browser.runtime.Port | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;

  function disconnect(): void {
    clearTimeout(retry);
    retry = undefined;
    const old = port;
    port = undefined;
    gate.setPolicy(null);
    try {
      old?.disconnect();
    } catch {
      // The extension context may already be gone.
    }
  }

  function reconnect(): void {
    disconnect();
    if (!ctx.isInvalid) retry = setTimeout(connect, 1_000);
  }

  function connect(): void {
    if (port || ctx.isInvalid) return;
    clearTimeout(retry);
    try {
      const connection = browser.runtime.connect({ name: policyPort });
      port = connection;
      connection.onDisconnect.addListener(() => {
        if (port !== connection) return;
        reconnect();
      });
      connection.onMessage.addListener((input: unknown) => {
        if (port !== connection) return;
        if (hasFields(input, 'type', 'policy') && input.type === 'POLICY') {
          gate.setPolicy(input.policy);
        } else if (hasFields(input, 'type', 'revision') && input.type === 'SUSPEND' && typeof input.revision === 'string') {
          gate.setPolicy(null);
          try {
            connection.postMessage({ type: 'SUSPENDED', revision: input.revision });
          } catch {
            reconnect();
          }
        } else {
          gate.setPolicy(null);
        }
      });
    } catch {
      reconnect();
    }
  }

  ctx.addEventListener(window, 'pagehide', disconnect);
  ctx.addEventListener(window, 'pageshow', connect);
  ctx.onInvalidated(() => {
    disconnect();
    gate.dispose();
  });
  connect();
}
