import { expect, test } from 'vitest'

import { FrozenURL, onInvalid, url } from '../src/index.js'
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

test('url allows http, https, mailto and tel by default; other protocols are bad input', () => {
  onInvalid(() => {})
  try {
    expect(url.hydrate('mailto:a@example.com')?.protocol).toBe('mailto:')
    expect(url.hydrate('tel:+15555550100')?.protocol).toBe('tel:')
    expect(url.hydrate('javascript:alert(1)')).toBeUndefined()
    expect(url.hydrate('JavaScript:alert(1)')).toBeUndefined()
    expect(url.hydrate('data:text/html,<script>alert(1)</script>')).toBeUndefined()
    expect(url.hydrate('ftp://example.com/a')).toBeUndefined()
  } finally {
    onInvalid(undefined)
  }
})

test('url checks a relative URL after it resolves against base', () => {
  onInvalid(() => {})
  try {
    expect(url.hydrate('//other.example/a', { base: 'https://example.com' })?.href).toBe(
      'https://other.example/a',
    )
    expect(url.hydrate('a', { base: 'javascript:void(0)/' })).toBeUndefined()
    expect(url.hydrate('javascript:alert(1)', { base: 'https://example.com' })).toBeUndefined()
  } finally {
    onInvalid(undefined)
  }
})

test('the protocols option sets the allowed protocols; "*" allows all', () => {
  onInvalid(() => {})
  try {
    expect(url.hydrate('ftp://example.com/a', { protocols: ['ftp:'] })?.protocol).toBe('ftp:')
    expect(url.hydrate('https://example.com', { protocols: ['ftp:'] })).toBeUndefined()
    expect(url.hydrate('data:,x', { protocols: '*' })?.protocol).toBe('data:')
  } finally {
    onInvalid(undefined)
  }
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
  bad: ['not a url', '/relative', '', 42, 'javascript:alert(1)'],
})
