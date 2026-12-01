import { expect, test } from 'vitest'

import { byteSize } from '../src/index.js'
import { conformance } from './conformance.js'

test('byte-size reads SI and IEC units', () => {
  expect(byteSize.hydrate('1 MiB')).toBe(1048576)
  expect(byteSize.hydrate('1.5KiB')).toBe(1536)
  expect(byteSize.hydrate('2 kB')).toBe(2000)
  expect(byteSize.hydrate('3 GB')).toBe(3e9)
  expect(byteSize.hydrate('512 B')).toBe(512)
  expect(byteSize.hydrate('1.005 kB')).toBe(1005)
  expect(byteSize.hydrate('4.35 MB')).toBe(4350000)
})

conformance(byteSize, {
  samples: [{ raw: 1048576 }, { raw: 0 }, { raw: '1 MiB', canonical: 1048576 }],
  bad: [-1, 1.5, '1.0001 kB', '5 parsecs', '', 'MiB'],
})
