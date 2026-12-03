import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { transform } from 'esbuild'
import { defineConfig } from 'vitest/config'

import { coreSourceAlias } from '../core/tests/vitest-alias.js'

// ember-source ships `ember`, `@ember/*` and `@glimmer/tracking` as plain ES modules, but only
// an Ember app's build maps the bare names to them. Map them here, so the legacy `Model` and the
// model-fragments extensions load in vitest. ember-source stays on 6.x: `@warp-drive/legacy`
// 5.8.0 imports `ember`, which ember-source 7 removed.
const emberPackages = join(
  dirname(
    createRequire(new URL('../warp-drive/package.json', import.meta.url)).resolve(
      'ember-source/package.json',
    ),
  ),
  'dist/packages',
)
const emberModule = (id: string) =>
  [join(emberPackages, `${id}.js`), join(emberPackages, id, 'index.js')].find(file =>
    existsSync(file),
  )

// WarpDrive reads build flags through @embroider/macros, which an Ember app's babel compiles
// away. Outside an app it throws, so the unit tests stand in for it; the Ember example apps
// exercise the real build.
export default defineConfig({
  plugins: [
    {
      name: 'ember-source-modules',
      enforce: 'pre',
      resolveId: id =>
        id === 'ember' || id.startsWith('@ember/') || id === '@glimmer/tracking'
          ? emberModule(id)
          : undefined,
    },
    {
      // Vite 8 leaves TC39 decorators and `accessor` in place, and Node cannot parse them, so
      // the tests that declare shapes with @field are lowered with esbuild first.
      name: 'lower-decorators',
      enforce: 'pre',
      async transform(code, id) {
        if (!/\.ts$/.test(id) || !(code.includes('accessor ') || code.includes('@Api(')))
          return null
        const out = await transform(code, {
          loader: 'ts',
          target: 'es2022',
          sourcefile: id,
          sourcemap: true,
        })
        return { code: out.code, map: out.map }
      },
    },
  ],
  resolve: {
    alias: {
      ...coreSourceAlias,
      '@millwork-ts/contract': fileURLToPath(new URL('../contract/src/index.ts', import.meta.url)),
      '@millwork-ts/warp-drive': fileURLToPath(
        new URL('../warp-drive/src/index.ts', import.meta.url),
      ),
      '@embroider/macros': fileURLToPath(
        new URL('../warp-drive/tests/embroider-macros.ts', import.meta.url),
      ),
    },
  },
  test: { server: { deps: { inline: [/@warp-drive/, /ember-source/, /@millwork-ts/] } } },
})
