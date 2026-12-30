import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['apps/extension/src/newmean/vendor/**', '**/dist/**', '**/.wxt/**', '**/.output/**', '**/coverage/**', '**/playwright-report/**', '**/test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
];
