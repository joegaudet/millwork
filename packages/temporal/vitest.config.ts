import { defineConfig } from 'vitest/config'

import { coreSourceAlias } from '../core/tests/vitest-alias.js'

export default defineConfig({
  resolve: { alias: coreSourceAlias },
  // A western zone catches the UTC-midnight bug of date-only values.
  test: { env: { TZ: 'America/Los_Angeles' }, setupFiles: ['./tests/setup.ts'] },
})
