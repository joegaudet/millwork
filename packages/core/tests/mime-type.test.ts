import { expect, test } from 'vitest'

import { mimeType } from '../src/index.js'
import { conformance } from './conformance.js'

test('mime-type splits type, subtype and parameters', () => {
  expect(mimeType.hydrate('Text/HTML; Charset=utf-8')).toEqual({
    type: 'text',
    subtype: 'html',
    parameters: { charset: 'utf-8' },
  })
  expect(mimeType.hydrate('multipart/form-data; boundary="a;b"')?.parameters).toEqual({
    boundary: 'a;b',
  })
})

conformance(mimeType, {
  samples: [
    { raw: 'application/json' },
    { raw: 'text/html; charset=utf-8' },
    { raw: 'TEXT/plain;charset=utf-8', canonical: 'text/plain; charset=utf-8' },
    { raw: 'multipart/form-data; boundary="a b"' },
  ],
  bad: ['text', 'text/', '/html', 'text/html; charset', 'a b/c', 42],
})
