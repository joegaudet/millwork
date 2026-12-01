import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

// The shared conformance helper imports core from source. The codec must use the same core
// module, or `onInvalid` in the helper does not see the reports of the codec.
export default defineConfig({
  resolve: {
    alias: {
      '@millwork-ts/core': fileURLToPath(new URL('../core/src/index.ts', import.meta.url)),
    },
  },
})
