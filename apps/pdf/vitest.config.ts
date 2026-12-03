import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['../docs/tests/setup.ts'],
    environment: 'jsdom',
    testTimeout: 20000,
  },
})
