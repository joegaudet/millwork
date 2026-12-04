// Spike S4 (plan section 6): the legacy door. Option A puts Millwork shapes on
// `@warp-drive/legacy/model-fragments`. Option B uses a plain `schema-object` in a legacy-mode
// schema from `withDefaults` (migration-support). The decision is in
// docs/adr/0003-legacy-door-base/index.html. The last block checks a real legacy `Model` class.
import { setOwner } from '@ember/application'
import { useLegacyStore } from '@warp-drive/legacy'
import { Model, attr } from '@warp-drive/legacy/model'
import { withDefaults } from '@warp-drive/legacy/model/migration-support'
import { withFragmentDefaults, withLegacy } from '@warp-drive/legacy/model-fragments'
import type { ObjectSchema } from '@warp-drive/core/types/schema/fields'
import { JSONAPICache } from '@warp-drive/json-api'
import { describe, expect, test } from 'vitest'

import { push, resource, warpDriveVersion } from './-store.js'

type Address = { city: string; zip: string }
type LegacyRecord = {
  hasDirtyAttributes: boolean
  changedAttributes(): Record<string, [unknown, unknown]>
  rollbackAttributes(): void
}
type Order = LegacyRecord & { note: string; shipTo: Address }
type FragmentAddress = Address & { hasDirtyAttributes: boolean; rollbackAttributes(): void }
type FragmentOrder = LegacyRecord & { note: string; shipTo: FragmentAddress }

const address = (type: string): ObjectSchema => ({
  type,
  identity: null,
  fields: [
    { kind: 'field', name: 'city' },
    { kind: 'field', name: 'zip' },
  ],
})

function legacyStore(schemas: Parameters<typeof useLegacyStore>[0]['schemas'], fragments: boolean) {
  const Store = useLegacyStore({
    linksMode: true,
    cache: JSONAPICache,
    modelFragments: fragments,
    schemas,
  })
  return new Store()
}

const payload = resource('order', '1', { note: 'n', shipTo: { city: 'A', zip: '1' } })

describe(`S4 option B (withDefaults + schema-object) on ${warpDriveVersion}`, () => {
  function setup() {
    const store = legacyStore(
      [
        withDefaults({
          type: 'order',
          fields: [
            { kind: 'field', name: 'note' },
            { kind: 'schema-object', name: 'shipTo', type: 'address' },
          ],
        }),
        address('address'),
      ],
      false,
    )
    return push<Order>(store, payload)
  }

  test('a legacy-mode record is editable with no checkout', () => {
    const record = setup()
    record.shipTo.city = 'B'
    expect(record.shipTo.city).toBe('B')
    expect(record.hasDirtyAttributes).toBe(true)
    expect(record.changedAttributes()).toEqual({
      shipTo: [
        { city: 'A', zip: '1' },
        { city: 'B', zip: '1' },
      ],
    })
  })

  test('rollbackAttributes restores the whole record', () => {
    const record = setup()
    record.note = 'x'
    record.shipTo.city = 'B'
    record.rollbackAttributes()
    expect(record.note).toBe('n')
    expect(record.shipTo.city).toBe('A')
    expect(record.hasDirtyAttributes).toBe(false)
  })
})

describe(`S4 option A (model-fragments) on ${warpDriveVersion}`, () => {
  function setup() {
    const store = legacyStore(
      [
        withLegacy({
          type: 'order',
          fields: [{ kind: 'field', name: 'note' }, withFragmentDefaults('address', 'shipTo')],
        }),
        address('fragment:address'),
      ],
      true,
    )
    return push<FragmentOrder>(store, payload)
  }

  test('the nested object is editable and has a per-object dirty flag', () => {
    const record = setup()
    record.shipTo.city = 'B'
    expect(record.shipTo.city).toBe('B')
    expect(record.shipTo.hasDirtyAttributes).toBe(true)
  })

  test('the nested rollback restores only that object', () => {
    const record = setup()
    record.note = 'x'
    record.shipTo.city = 'B'
    record.shipTo.rollbackAttributes()
    expect(record.shipTo.city).toBe('A')
    expect(record.note).toBe('x')
  })

  test('the nested dirty flag is per top-level field, not per path', () => {
    const record = setup()
    record.shipTo.zip = '2'
    // Only zip changed, but the whole `shipTo` object reports dirty, and no API names the path.
    expect(record.shipTo.hasDirtyAttributes).toBe(true)
    expect(Object.keys(record.changedAttributes())).toEqual(['shipTo'])
  })
})

describe(`S4 legacy Model on ${warpDriveVersion}`, () => {
  type ModelOrder = LegacyRecord & { total: unknown; shipTo: Address }

  function setup() {
    // The classic `extend` form, because `attr` is a legacy (stage 1) decorator.
    const { extend } = Model as unknown as {
      extend(fields: object): { create(props: object): unknown }
    }
    const Order = extend.call(Model, { total: attr('money'), shipTo: attr() })
    const store = new (useLegacyStore({ linksMode: true, cache: JSONAPICache }))()
    // An Ember app gives the owner; it resolves `model:order` to the class.
    setOwner(store, {
      factoryFor: (name: string) =>
        name === 'model:order'
          ? { class: Order, create: (props: object) => Order.create(props) }
          : undefined,
    })
    return push<ModelOrder>(
      store,
      resource('order', '1', {
        total: { amount: 1999, currency: 'USD' },
        shipTo: { city: 'A', zip: '1' },
      }),
    )
  }

  test('a Model attr transform does not run on push: the record shows the raw value', () => {
    expect(setup().total).toEqual({ amount: 1999, currency: 'USD' })
  })

  test('an in-place edit of a plain object attr is not tracked', () => {
    const record = setup()
    record.shipTo.city = 'B'
    expect(record.hasDirtyAttributes).toBe(false)
    expect(record.changedAttributes()).toEqual({})
  })
})
