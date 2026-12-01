import { expect, test } from 'vitest'

import { codecs, codecFactories } from '../src/index.js'

test('the registry keys each codec by its name', () => {
  const names = Object.keys(codecs)
  expect(names.length).toBe(24)
  for (const [name, codec] of Object.entries(codecs)) expect(codec.name).toBe(name)
  expect(Object.isFrozen(codecs)).toBe(true)
  for (const name of [
    'money',
    'decimal',
    'number-string',
    'boolean-ish',
    'time-zone',
    'i18n-text',
  ]) {
    expect(names).toContain(name)
  }
})

test('the factories are in their own registry', () => {
  expect(Object.keys(codecFactories).sort()).toEqual(['array', 'map', 'nullable', 'range', 'set'])
})
