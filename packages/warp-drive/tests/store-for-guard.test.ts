// WarpDrive does not make `storeFor` public. If a WarpDrive version removes it, Millwork must
// give a clear error, not a "storeFor is not a function" error deep in a read.
import { decimal } from '@millwork-ts/core'
import { expect, test, vi } from 'vitest'

import { transformation } from '../src/index.js'

vi.mock('@warp-drive/core', async importOriginal => ({
  ...(await importOriginal<object>()),
  storeFor: undefined,
}))

test('a WarpDrive version with no storeFor gives a clear error', () => {
  const t = transformation(decimal)
  expect(() => t.hydrate('1.5', { field: 'total' }, {} as never)).toThrow(
    /@warp-drive\/core has no "storeFor".*WarpDrive version/,
  )
})
