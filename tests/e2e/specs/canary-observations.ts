import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

export async function hasCanaryInDom(page: Page, marker: string, originalComposer?: Locator) {
  const composer = await originalComposer?.elementHandle();
  try {
    return await page.evaluate(({ marker, composer }) => {
      const remaining: Node[] = [document];
      while (remaining.length) {
        const node = remaining.pop();
        if (!node) break;
        if (node.nodeValue?.includes(marker)) return true;

        if (node instanceof Element) {
          if (Array.from(node.attributes).some(({ name, value }) =>
            name.includes(marker) || value.includes(marker))) return true;
          if (node === composer) continue;
          if ((node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) &&
              node.value.includes(marker)) return true;
          if (node.shadowRoot) remaining.push(node.shadowRoot);
          if (node instanceof HTMLTemplateElement) remaining.push(node.content);
        }

        for (const child of node.childNodes) remaining.push(child);
      }
      return false;
    }, { marker, composer: composer ?? null });
  } finally {
    await composer?.dispose();
  }
}

export async function checkCanaryPageStores(page: Page, marker: string) {
  const observed = await page.evaluate(async (needle) => ({
    canaryInWebStorageOrCookies: [JSON.stringify(localStorage), JSON.stringify(sessionStorage), document.cookie]
      .some((value) => value.includes(needle)),
    indexedDatabases: (await indexedDB.databases()).length,
    cacheNames: globalThis.caches ? (await caches.keys()).length : null,
  }), marker);
  expect(observed.canaryInWebStorageOrCookies).toBe(false);
  expect(observed.indexedDatabases).toBe(0);
  expect(observed.cacheNames).toBe(page.url().startsWith('http:') ? null : 0);
}
