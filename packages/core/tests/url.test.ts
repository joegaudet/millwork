import { expect, test } from 'vitest'

import { FrozenURL, url } from '../src/index.js'
import { conformance } from './conformance.js'

test('url gives a frozen URL: the setters throw', () => {
  const value = url.hydrate('https://example.com/a?b=1') as URL
  expect(value).toBeInstanceOf(URL)
  expect(value).toBeInstanceOf(FrozenURL)
  expect(value.hostname).toBe('example.com')
  expect(() => {
    value.pathname = '/x'
  }).toThrow(TypeError)
  expect(() => {
    value.href = 'https://other.example/'
  }).toThrow(TypeError)
  value.searchParams.set('b', '2')
  expect(value.href).toBe('https://example.com/a?b=1')
})

test('url resolves against the base option, and equals compares href', () => {
  const value = url.hydrate('/a', { base: 'https://example.com' }) as URL
  expect(value.href).toBe('https://example.com/a')
  expect(url.equals(value, new FrozenURL('https://example.com/a'))).toBe(true)
  expect(url.serialize(new URL('https://example.com'))).toBe('https://example.com/')
})

conformance(url, {
  samples: [
    { raw: 'https://example.com/a?b=1#c' },
    { raw: 'HTTPS://Example.COM', canonical: 'https://example.com/' },
    {
      raw: 'docs',
      options: { base: 'https://example.com/x/' },
      canonical: 'https://example.com/x/docs',
    },
  ],
  bad: ['not a url', '/relative', '', 42],
})
