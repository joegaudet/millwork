import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The shared conformance helper imports core from its source. The codecs must use the same
  // copy, or `onInvalid` in the helper does not see their reports.
  resolve: {
    alias: {
      '@millwork-ts/core': fileURLToPath(new URL('../core/src/index.ts', import.meta.url)),
    },
  },
  // A western zone catches the UTC-midnight bug of date-only values.
  test: { env: { TZ: 'America/Los_Angeles' }, setupFiles: ['./tests/setup.ts'] },
})
