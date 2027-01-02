import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/**/*.{test,spec}.ts',
      'apps/**/*.{test,spec}.{ts,tsx}',
      'tests/evaluation/**/*.{test,spec}.ts',
      'tools/business/*.test.ts',
    ],
  },
});
