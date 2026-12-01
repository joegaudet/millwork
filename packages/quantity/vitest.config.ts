import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

// The shared conformance helper imports core from source. Point this package at the same
// source, so that `onInvalid` in the tests and in the codecs is one module, not two.
export default defineConfig({
  resolve: {
    alias: {
      '@millwork-ts/core': fileURLToPath(new URL('../core/src/index.ts', import.meta.url)),
    },
  },
})
