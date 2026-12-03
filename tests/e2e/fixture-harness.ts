import { fileURLToPath } from 'node:url';
import type { BrowserContext, Page } from '@playwright/test';

export const fixtureOrigin = 'http://lovconf-fixture.invalid';

const assets = new Map([
  ['/chatgpt', { name: 'chatgpt.html', contentType: 'text/html; charset=utf-8' }],
  ['/claude', { name: 'claude.html', contentType: 'text/html; charset=utf-8' }],
  ['/fixture.js', { name: 'fixture.js', contentType: 'text/javascript; charset=utf-8' }],
]);

export async function isolateFixtureContext(context: BrowserContext) {
  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const asset = assets.get(url.pathname);
    if (url.origin !== fixtureOrigin || url.search || request.method() !== 'GET' || !asset) {
      await route.abort('blockedbyclient');
      return;
    }
    await route.fulfill({
      path: fileURLToPath(new URL(`./fixtures/${asset.name}`, import.meta.url)),
      contentType: asset.contentType,
    });
  });
  await context.setOffline(true);
}

declare global {
  interface Window {
    readonly lovconfFixture: { submissions(): string[] };
  }
}

export function readFixtureSubmissions(page: Page): Promise<string[]> {
  return page.evaluate(() => window.lovconfFixture.submissions());
}
