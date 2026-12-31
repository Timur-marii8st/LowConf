import type { BrowserContext, Worker } from '@playwright/test';

// Extensions need full Chromium in headless mode, not the default headless shell.
// https://playwright.dev/docs/chrome-extensions
export function extensionOptions(directory: string) {
  return {
    channel: 'chromium',
    ...(process.env.LOVCONF_CHROMIUM_PATH ? { executablePath: process.env.LOVCONF_CHROMIUM_PATH } : {}),
    args: [
      `--disable-extensions-except=${directory}`,
      `--load-extension=${directory}`,
      '--disable-background-networking',
      '--disable-quic',
      '--disable-sync',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--proxy-server=http://127.0.0.1:9',
      '--proxy-bypass-list=<-loopback>',
    ],
  };
}

export async function extensionWorker(context: BrowserContext) {
  const isBackground = (worker: Worker) => /^chrome-extension:\/\/[a-p]{32}\/background\.js$/u.test(worker.url());
  const running = context.serviceWorkers().find(isBackground);
  if (running) return running;
  try {
    return await context.waitForEvent('serviceworker', { predicate: isBackground, timeout: 15_000 });
  } catch {
    throw new Error('MV3 background worker unavailable. Check the extension bundle and full Chromium binary.');
  }
}
