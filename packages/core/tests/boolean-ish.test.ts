import { expect, test } from 'vitest'

import { booleanIsh } from '../src/index.js'
import { conformance } from './conformance.js'

test('boolean-ish reads the common tokens', () => {
  for (const raw of [true, 1, '1', 'true', 'TRUE', 'y', 'Yes', 't', 'on']) {
    expect(booleanIsh.hydrate(raw)).toBe(true)
  }
  for (const raw of [false, 0, '0', 'false', 'N', 'no', 'f', 'off']) {
    expect(booleanIsh.hydrate(raw)).toBe(false)
  }
})

conformance(booleanIsh, {
  samples: [
    { raw: true },
    { raw: false },
    { raw: 'Y', canonical: true },
    { raw: 'Y', options: { true: 'Y', false: 'N' } },
    { raw: 0, options: { true: 1, false: 0 } },
  ],
  bad: ['maybe', '', 2, -1, {}, []],
})
