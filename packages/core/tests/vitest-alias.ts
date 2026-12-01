import { fileURLToPath } from 'node:url'

/**
 * The vitest alias that each package except core uses. `conformance.ts` imports core from its
 * source, so the codecs under test must use the same source. Else `onInvalid` has two module
 * copies, and the helper does not see the reports of the codecs.
 */
export const coreSourceAlias = {
  '@millwork-ts/core': fileURLToPath(new URL('../src/index.ts', import.meta.url)),
}
