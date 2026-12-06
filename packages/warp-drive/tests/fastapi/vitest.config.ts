// The FastAPI integration test: real WarpDrive against the example app of
// python/millwork-fastapi. It needs uv on the PATH. The default config leaves it out.
import { fileURLToPath } from 'node:url'

import { configDefaults, defineConfig } from 'vitest/config'

import base from '../../vitest.config.js'

export default defineConfig({
  ...base,
  root: fileURLToPath(new URL('../..', import.meta.url)),
  resolve: {
    ...base.resolve,
    alias: {
      ...base.resolve?.alias,
      // The source, the same as core: the CI job of this test does not run `pnpm build`.
      '@millwork-ts/temporal': fileURLToPath(
        new URL('../../../temporal/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    ...base.test,
    include: ['tests/fastapi/**/*.test.ts'],
    exclude: configDefaults.exclude,
    // The first run can install the Python packages before the server starts.
    hookTimeout: 180_000,
    testTimeout: 30_000,
  },
})
