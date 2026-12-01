import { expect, test } from 'vitest'

import { email } from '../src/index.js'
import { conformance } from './conformance.js'

test('email lower-cases the domain only', () => {
  expect(email.hydrate('Joe.Smith@Example.COM')).toBe('Joe.Smith@example.com')
  expect(email.equals('A@x.com', 'A@X.com')).toBe(true)
  expect(email.equals('A@x.com', 'a@x.com')).toBe(false)
})

conformance(email, {
  samples: [
    { raw: 'joe@example.com' },
    { raw: 'Joe@EXAMPLE.com', canonical: 'Joe@example.com' },
    { raw: 'first.last+tag@sub.example.org' },
  ],
  bad: ['joe', 'joe@', '@example.com', 'a b@example.com', 'a@b@c.com', 42],
})
