import type { StandardSchemaV1 } from '@standard-schema/spec'
import { expect, test, vi } from 'vitest'

import {
  Money,
  Value,
  arrayOf,
  field,
  money,
  onInvalid,
  reportInvalid,
  toStandardSchema,
  type Codec,
  type MoneyRaw,
} from '../src/index.js'

test('toStandardSchema validates the raw form and gives the value', async () => {
  const schema: StandardSchemaV1<MoneyRaw, Money> = toStandardSchema(money, { wire: 'decimal' })
  expect(schema['~standard'].version).toBe(1)
  expect(schema['~standard'].vendor).toBe('millwork')
  const ok = await schema['~standard'].validate({ amount: '19.99', currency: 'USD' })
  expect('value' in ok && ok.value.equals(Money.fromMinor(1999, 'USD'))).toBe(true)
})

test('bad input gives issues and no onInvalid report', async () => {
  const report = vi.fn()
  onInvalid(report)
  try {
    const schema = toStandardSchema(money)
    const result = await schema['~standard'].validate({ amount: 'x', currency: 'USD' })
    expect(result.issues?.[0]?.message).toMatch(/money/)
    const missing = await schema['~standard'].validate(null)
    expect(missing.issues).toHaveLength(1)
    expect(report).not.toHaveBeenCalled()
  } finally {
    onInvalid(undefined)
  }
})

test('a codec with no parse still validates, through a quiet hydrate', async () => {
  const report = vi.fn()
  onInvalid(report)
  try {
    const plain = handWritten()
    const schema = toStandardSchema(plain)
    expect(await schema['~standard'].validate('3')).toEqual({ value: 3 })
    expect((await schema['~standard'].validate('x')).issues).toHaveLength(1)
    expect(report).not.toHaveBeenCalled()
  } finally {
    onInvalid(undefined)
  }
  expect(arrayOf(money).parse).toBeDefined()
})

// A hand-written codec with no `parse`, as a test double.
function handWritten(): Codec<string, number> {
  return {
    name: 'free',
    isValue: (input): input is number => typeof input === 'number',
    equals: Object.is,
    hydrate(raw) {
      const n = Number(raw)
      if (!Number.isNaN(n)) return n
      reportInvalid({ codec: 'free', raw, error: new TypeError('bad') })
      return undefined
    },
    serialize: value => (value === null || value === undefined ? null : String(value)),
  }
}

test('toStandardSchema takes a shape or value class, the same as shapeSchema', async () => {
  class Tag extends Value {
    static override type = 'standard-schema-tag'
    @field accessor label!: string
  }
  const schema: StandardSchemaV1<unknown, Tag> = toStandardSchema(Tag)
  const ok = await schema['~standard'].validate({ label: 'a' })
  expect('value' in ok && ok.value instanceof Tag).toBe(true)
  const bad = await schema['~standard'].validate({})
  expect(bad.issues?.[0]?.path).toEqual(['label'])
})
