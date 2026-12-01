import { expect, test } from 'vitest'

import { codecs, geohash, wkt } from '../src/index.js'

test('the root entry gives each codec and the codecs record', () => {
  expect(codecs).toEqual({ wkt, geohash })
})
