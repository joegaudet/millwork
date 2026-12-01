import { expect, test } from 'vitest'

import { uuid } from '../src/index.js'
import { conformance } from './conformance.js'

test('uuid equals ignores case', () => {
  expect(
    uuid.equals('0190A6E4-8F5B-7C3D-9E21-4A5B6C7D8E9F', '0190a6e4-8f5b-7c3d-9e21-4a5b6c7d8e9f'),
  ).toBe(true)
})

conformance(uuid, {
  samples: [
    { raw: '0190a6e4-8f5b-7c3d-9e21-4a5b6c7d8e9f' },
    {
      raw: '0190A6E4-8F5B-7C3D-9E21-4A5B6C7D8E9F',
      canonical: '0190a6e4-8f5b-7c3d-9e21-4a5b6c7d8e9f',
    },
    { raw: '00000000-0000-0000-0000-000000000000' },
  ],
  bad: [
    '0190a6e48f5b7c3d9e214a5b6c7d8e9f',
    'not-a-uuid',
    '0190a6e4-8f5b-7c3d-9e21-4a5b6c7d8e9g',
    1,
  ],
})
