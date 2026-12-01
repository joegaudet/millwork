import { describe, expect, test } from 'vitest'

import {
  Money,
  Shape,
  Value,
  definitionOf,
  field,
  latlng,
  rawOf,
  shape,
  value,
  type LatLng,
} from '../../src/index.js'

class Address extends Shape {
  static override type = 'address'
  @field accessor line1!: string
  @field() accessor city!: string
  @field('country') accessor country!: string
  @field(latlng, { optional: true }) accessor location: LatLng | undefined
}

class Price extends Value {
  static override type = 'price'
  @field('money', { wire: 'decimal' }) accessor amount!: Money
  @field accessor label!: string
}

describe('declaration', () => {
  test('the class form and the JSON form make the same definition', () => {
    const AddressJson = shape({
      type: 'address',
      fields: [
        { name: 'line1' },
        { name: 'city' },
        { name: 'country', codec: 'country' },
        { name: 'location', codec: latlng, optional: true },
      ],
    })
    expect(definitionOf(AddressJson)).toEqual(definitionOf(Address))
    expect(definitionOf(Address)).toEqual({
      kind: 'shape',
      type: 'address',
      fields: [
        { name: 'line1', optional: false },
        { name: 'city', optional: false },
        { name: 'country', codec: 'country', optional: false },
        { name: 'location', codec: latlng, optional: true },
      ],
    })
  })

  test('the JSON form gives a class with the same power', () => {
    const PriceJson = value({
      type: 'price',
      fields: [{ name: 'amount', codec: 'money', options: { wire: 'decimal' } }, { name: 'label' }],
    })
    expect(definitionOf(PriceJson)).toEqual(definitionOf(Price))
    const price = PriceJson.fromRaw({ amount: { amount: '1.50', currency: 'USD' }, label: 'a' })
    expect((price as unknown as Price).amount.toDecimalString()).toBe('1.50')
  })

  test('the legacy decorator form (Ember) collects the same fields', () => {
    class Legacy extends Shape {
      static override type = 'address'
      declare line1: string
      declare city: string
      declare country: string
      declare location: LatLng | undefined
    }
    const decorate = (decorator: unknown, key: string) =>
      (decorator as (proto: object, key: string) => PropertyDescriptor | void)(
        Legacy.prototype,
        key,
      )
    for (const [decorator, key] of [
      [field, 'line1'],
      [field(), 'city'],
      [field('country'), 'country'],
      [field(latlng, { optional: true }), 'location'],
    ] as const) {
      const descriptor = decorate(decorator, key)
      if (descriptor) Object.defineProperty(Legacy.prototype, key, descriptor)
    }
    expect(definitionOf(Legacy)).toEqual(definitionOf(Address))
    const address = Legacy.fromRaw({ line1: '1 Main', city: 'A', country: 'CA' })
    expect(address.city).toBe('A')
  })
})

describe('shape reads and writes', () => {
  const raw = { line1: '1 Main', city: 'Toronto', country: 'CA', location: [43.7, -79.4] }

  test('fields hydrate through their codecs; a codec value keeps its identity', () => {
    const address = Address.fromRaw(raw)
    expect(address.city).toBe('Toronto')
    expect(address.location).toEqual({ lat: 43.7, lng: -79.4 })
    expect(address.location).toBe(address.location)
  })

  test('a write changes the raw value and keeps the other fields', () => {
    const address = Address.fromRaw(raw)
    address.city = 'Ottawa'
    expect(rawOf(address)).toEqual({ ...raw, city: 'Ottawa' })
    expect(raw.city).toBe('Toronto')
  })

  test('new Shape(values) serializes the values through the codecs', () => {
    const address = new Address({ city: 'A', location: { lat: 1, lng: 2 } })
    expect(rawOf(address)).toEqual({ city: 'A', location: { lat: 1, lng: 2 } })
    expect(address.isDirty).toBe(false)
  })

  test('a shape compares field by field with the codec equals', () => {
    const a = Address.fromRaw({ city: 'A', location: { lat: 1, lng: 2 } })
    const b = Address.fromRaw({ city: 'A', location: [1, 2] })
    expect(a.equals(b)).toBe(true)
    b.city = 'B'
    expect(a.equals(b)).toBe(false)
  })
})

describe('values', () => {
  test('a value is immutable', () => {
    const price = new Price({ amount: Money.fromDecimal('1.00', 'USD'), label: 'a' })
    expect(() => {
      price.label = 'b'
    }).toThrow(TypeError)
    expect(price.label).toBe('a')
  })

  test('with() gives a copy with changes', () => {
    const price = new Price({ amount: Money.fromDecimal('1.00', 'USD'), label: 'a' })
    const next = price.with({ label: 'b' })
    expect(next).toBeInstanceOf(Price)
    expect(next.label).toBe('b')
    expect(next.amount.equals(price.amount)).toBe(true)
    expect(price.label).toBe('a')
  })

  test('values compare structurally with the codec equals', () => {
    const a = Price.fromRaw({ amount: { amount: '1.0', currency: 'USD' }, label: 'a' })
    const b = Price.fromRaw({ amount: { amount: '1.00', currency: 'USD' }, label: 'a' })
    expect(a.equals(b)).toBe(true)
    expect(a.equals(b.with({ label: 'x' }))).toBe(false)
  })

  test('a Value class is a codec', () => {
    const codec = Price.codec
    expect(codec.name).toBe('price')
    const price = codec.hydrate({ amount: { amount: '2.00', currency: 'USD' }, label: 'p' })
    expect(price).toBeInstanceOf(Price)
    expect(codec.serialize(price)).toEqual({
      amount: { amount: '2.00', currency: 'USD' },
      label: 'p',
    })
    expect(() => codec.serialize({ label: 'p' } as never)).toThrow(TypeError)
  })
})
