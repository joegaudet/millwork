import { describe, expect, test } from 'vitest'

import { Shape, field, rawOf } from '../../src/index.js'

class Inner extends Shape {
  static override type = 'proto-inner'
  @field accessor label!: string
}

class Holder extends Shape {
  static override type = 'proto-holder'
  @field accessor name!: string
  @field('bigint') accessor total!: bigint
  @field(Inner) accessor inner!: Inner
}

// JSON.parse makes `__proto__` an own key. A copy with `out[key] = value` sets the prototype.
const wire = () =>
  JSON.parse(
    '{"__proto__":{"name":"inherited","x":1},"name":"a","total":5,"inner":{"__proto__":{"label":"bad"},"label":"l"}}',
  ) as unknown

describe('an own __proto__ key in raw JSON', () => {
  test('a write keeps the prototype of the raw copy, and fields read correctly', () => {
    const h = Holder.fromRaw(wire())
    h.total = 6n
    h.inner.label = 'm'
    const raw = rawOf(h) as Record<string, unknown>
    expect(Object.getPrototypeOf(raw)).toBe(Object.prototype)
    expect(Object.getPrototypeOf(raw['inner'])).toBe(Object.prototype)
    expect(Object.hasOwn(raw, '__proto__')).toBe(true)
    expect((raw as { x?: unknown }).x).toBeUndefined()
    expect(h.name).toBe('a')
    expect(h.total).toBe(6n)
    expect(h.inner.label).toBe('m')
    expect(({} as { x?: unknown }).x).toBeUndefined()
  })

  test('a rollback keeps the prototype of the raw copy', () => {
    const h = Holder.fromRaw(wire())
    h.total = 6n
    h.rollback(['total'])
    expect(Object.getPrototypeOf(rawOf(h))).toBe(Object.prototype)
    expect(h.total).toBe(5n)
  })
})
