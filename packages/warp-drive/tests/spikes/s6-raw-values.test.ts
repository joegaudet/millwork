// Spike S6 (plan section 6): what `kind: 'object'` does to a class instance, and what the cache
// does to raw values. The decision is in docs/adr/0001-codec-field-kind/index.html.
import { recordIdentifierFor } from '@warp-drive/core'
import { checkout } from '@warp-drive/core/reactive'
import type { ObjectValue, Value } from '@warp-drive/core/types/json/raw'
import { describe, expect, test } from 'vitest'

import { polarisStore, push, resource, transformation, warpDriveVersion } from './-store.js'

class Money {
  constructor(
    readonly amount: number,
    readonly currency: string,
  ) {}
}

const received: unknown[] = []
const money = transformation<{ amount: number; currency: string }, Money>(
  'money',
  raw => new Money(raw!.amount, raw!.currency),
  value => {
    received.push(value)
    return { amount: value.amount, currency: value.currency }
  },
)

type Order = { asObject: Money; asField: Money; shipTo: unknown }

function setup(attributes: Record<string, unknown>) {
  const store = polarisStore({
    schemas: [
      {
        type: 'order',
        identity: { kind: '@id', name: 'id' },
        fields: [
          { kind: 'object', name: 'asObject', type: 'money' },
          { kind: 'field', name: 'asField', type: 'money' },
          { kind: 'field', name: 'shipTo' },
        ],
      },
    ],
    transformations: [money],
  })
  // The cast lets a test push a raw value that is not JSON (a class instance or a bigint).
  const record = push<Order>(store, resource('order', '1', attributes as Record<string, Value>))
  return { store, record, key: recordIdentifierFor(record) }
}

describe(`S6 on @warp-drive/core ${warpDriveVersion}`, () => {
  test('kind: object spreads the value, so serialize gets a plain object, not the class', async () => {
    const { record } = setup({ asObject: { amount: 1, currency: 'USD' } })
    const editable = await checkout<Order>(record)
    received.length = 0
    editable.asObject = new Money(2, 'EUR')
    expect(received[0]).not.toBeInstanceOf(Money)
    expect(received[0]).toEqual({ amount: 2, currency: 'EUR' })
    // The read side wraps the hydrated value in a managed object, so it is not a Money either.
    expect(editable.asObject).not.toBeInstanceOf(Money)
  })

  test('kind: field gives the value to serialize as it is', async () => {
    const { record } = setup({ asField: { amount: 1, currency: 'USD' } })
    const editable = await checkout<Order>(record)
    received.length = 0
    const value = new Money(2, 'EUR')
    editable.asField = value
    expect(received[0]).toBe(value)
    expect(editable.asField).toBeInstanceOf(Money)
  })

  test('a nested write copies the raw value with structuredClone (a class prototype is lost)', () => {
    const remote = { city: 'A', at: new Money(1, 'USD') }
    const { store, key } = setup({ shipTo: remote })
    store.cache.setAttr(key, ['shipTo', 'city'], 'B')
    const local = store.cache.getAttr(key, 'shipTo') as ObjectValue
    expect(local).not.toBe(remote)
    expect(remote.city).toBe('A')
    expect(local.at).not.toBeInstanceOf(Money)
    expect(local.at).toEqual({ amount: 1, currency: 'USD' })
  })

  test('a raw value that structuredClone cannot copy makes a nested write throw', () => {
    const { store, key } = setup({ shipTo: { city: 'A', format: () => 'A' } })
    expect(() => store.cache.setAttr(key, ['shipTo', 'city'], 'B')).toThrow(/could not be cloned/)
  })

  test('a bigint raw value is not JSON: it breaks the wire and the nested revert check', () => {
    const { store, key } = setup({ shipTo: { city: 'A', cents: 1n } })
    // structuredClone copies a bigint, so the nested write works.
    store.cache.setAttr(key, ['shipTo', 'city'], 'B')
    expect(() => JSON.stringify(store.cache.getAttr(key, 'shipTo'))).toThrow(TypeError)
    // The revert check uses JSON.stringify in a try block. It throws, so the change stays.
    store.cache.setAttr(key, ['shipTo', 'city'], 'A')
    expect(Object.keys(store.cache.changedAttrs(key))).toEqual(['shipTo'])
  })
})
