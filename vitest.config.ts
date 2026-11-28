import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    env: { NODE_ENV: 'test' },
    testTimeout: 20000,
  },
});
