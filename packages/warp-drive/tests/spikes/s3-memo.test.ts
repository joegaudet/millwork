// Spike S3 (plan section 6): `record.field === record.field` for a Transformation that returns
// an object. The decision is in docs/adr/0002-memo-cache/index.html.
import { recordIdentifierFor } from '@warp-drive/core'
import { checkout } from '@warp-drive/core/reactive'
import type { Transformation } from '@warp-drive/core/reactive'
import type { ObjectValue, Value } from '@warp-drive/core/types/json/raw'
import { Type } from '@warp-drive/core/types/symbols'
import { describe, expect, test } from 'vitest'

import { polarisStore, push, resource, transformation, warpDriveVersion } from './-store.js'

type RawMoney = { amount: number; currency: string }
type Money = Readonly<RawMoney>
type Order = { total: Money; subtotal: Money }

let hydrateCount = 0
const money = transformation<RawMoney, Money>(
  'money',
  raw => {
    hydrateCount++
    return Object.freeze({ ...raw! })
  },
  value => ({ ...value }),
)

// The prototype memo. `hydrate` gets (raw, options, record), but not the field name. So the
// Millwork field helper puts the field name in `options.field`.
const memo = new WeakMap<object, Map<string, { raw: unknown; value: unknown }>>()
function memoized<Raw extends Value, Hydrated>(
  inner: Transformation<Raw, Hydrated>,
): Transformation<Raw, Hydrated> {
  return {
    [Type]: inner[Type],
    serialize: (value, options, record) => inner.serialize(value, options, record),
    hydrate(raw, options, record) {
      const field = String((options as ObjectValue | null)?.field)
      let fields = memo.get(record)
      if (!fields) memo.set(record, (fields = new Map()))
      const hit = fields.get(field)
      if (hit && hit.raw === raw) return hit.value as Hydrated
      const value = inner.hydrate(raw, options, record)
      fields.set(field, { raw, value })
      return value
    },
  }
}

function setup(transform: Transformation<RawMoney, Money>) {
  const store = polarisStore({
    schemas: [
      {
        type: 'order',
        identity: { kind: '@id', name: 'id' },
        fields: [
          { kind: 'field', name: 'total', type: 'money', options: { field: 'total' } },
          { kind: 'field', name: 'subtotal', type: 'money', options: { field: 'subtotal' } },
        ],
      },
    ],
    transformations: [transform],
  })
  const record = push<Order>(
    store,
    resource('order', '1', {
      total: { amount: 1, currency: 'USD' },
      subtotal: { amount: 2, currency: 'USD' },
    }),
  )
  return { store, record }
}

describe(`S3 on @warp-drive/core ${warpDriveVersion}`, () => {
  test('with no memo, each read hydrates again and gives a new object', () => {
    const { record } = setup(money)
    hydrateCount = 0
    expect(record.total).not.toBe(record.total)
    expect(hydrateCount).toBe(2)
  })

  test('the raw cache value is the same reference between reads', () => {
    const { store, record } = setup(money)
    const key = recordIdentifierFor(record)
    expect(store.cache.getRemoteAttr(key, 'total')).toBe(store.cache.getRemoteAttr(key, 'total'))
    expect(store.cache.getAttr(key, 'total')).toBe(store.cache.getAttr(key, 'total'))
  })

  test('with the memo, each read gives the same object until the raw value changes', async () => {
    const { store, record } = setup(memoized(money))
    hydrateCount = 0
    expect(record.total).toBe(record.total)
    expect(record.subtotal).toBe(record.subtotal)
    expect(record.total).not.toBe(record.subtotal)
    expect(hydrateCount).toBe(2)

    const before = record.total
    store.push(resource('order', '1', { total: { amount: 5, currency: 'USD' } }))
    expect(record.total).not.toBe(before)
    expect(record.total.amount).toBe(5)
    expect(record.total).toBe(record.total)
  })

  test('a push with equal JSON gives a new raw reference, so the memo hydrates again', () => {
    const { store, record } = setup(memoized(money))
    const before = record.total
    store.push(resource('order', '1', { total: { amount: 1, currency: 'USD' } }))
    expect(record.total).not.toBe(before)
    expect(record.total).toEqual(before)
  })

  test('the memo follows local writes on the editable record', async () => {
    const { record } = setup(memoized(money))
    const editable = await checkout<Order>(record)
    const remote = editable.total
    editable.total = { amount: 9, currency: 'EUR' }
    expect(editable.total).not.toBe(remote)
    expect(editable.total).toBe(editable.total)
    expect(record.total).toBe(record.total)
    expect(record.total.amount).toBe(1)
  })
})

// For `kind: 'array'`, WarpDrive calls `hydrate(rawItem, options, record)`. It does not give the
// index, so all elements share one (record, field) slot.
const byRaw = new WeakMap<object, unknown>()
function memoizedByRaw<Raw extends Value, Hydrated>(
  inner: Transformation<Raw, Hydrated>,
): Transformation<Raw, Hydrated> {
  return {
    ...inner,
    [Type]: inner[Type],
    hydrate(raw, options, record) {
      // shortcut: an object raw only; a primitive element has no key yet (open item for M2).
      if (raw === null || typeof raw !== 'object') return inner.hydrate(raw, options, record)
      if (!byRaw.has(raw)) byRaw.set(raw, inner.hydrate(raw, options, record))
      return byRaw.get(raw) as Hydrated
    },
  }
}

function arraySetup(transform: Transformation<RawMoney, Money>) {
  const store = polarisStore({
    schemas: [
      {
        type: 'order',
        identity: { kind: '@id', name: 'id' },
        fields: [
          { kind: 'array', name: 'prices', type: 'array:money', options: { field: 'prices' } },
        ],
      },
    ],
    transformations: [{ ...transform, [Type]: 'array:money' }],
  })
  return push<{ prices: Money[] }>(
    store,
    resource('order', '1', {
      prices: [
        { amount: 1, currency: 'USD' },
        { amount: 2, currency: 'USD' },
      ],
    }),
  )
}

describe(`S3 array elements on @warp-drive/core ${warpDriveVersion}`, () => {
  test('the (record, field) memo fails for array elements: they share one slot', () => {
    const record = arraySetup(memoized(money))
    const first = record.prices[0]
    expect(record.prices[1]).not.toBe(first)
    expect(record.prices[0]).not.toBe(first)
  })

  test('a memo keyed by the raw element object keeps element identity', () => {
    const record = arraySetup(memoizedByRaw(money))
    const first = record.prices[0]
    expect(record.prices[1]).not.toBe(first)
    expect(record.prices[0]).toBe(first)
  })
})
