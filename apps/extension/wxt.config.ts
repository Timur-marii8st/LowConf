import { defineConfig } from 'wxt';

export default defineConfig({
  hooks: {
    'entrypoints:found'(wxt, entries) {
      if (wxt.config.outDir.includes('/.output/ner/')) return;
      for (let i = entries.length - 1; i >= 0; i--) {
        if (['extra', 'offscreen'].includes(entries[i]!.name)) entries.splice(i, 1);
      }
    },
  },
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'LovConf',
    description: 'Локальная проверка черновиков перед отправкой',
    permissions: ['storage'],
  },
});
