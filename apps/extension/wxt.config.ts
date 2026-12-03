import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'LovConf',
    description: 'Локальная проверка черновиков перед отправкой',
    permissions: ['storage'],
  },
});
