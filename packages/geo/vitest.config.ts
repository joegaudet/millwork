import { defineConfig } from 'vitest/config'

import { coreSourceAlias } from '../core/tests/vitest-alias.js'

export default defineConfig({
  resolve: { alias: coreSourceAlias },
})
