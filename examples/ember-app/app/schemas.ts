import type { Money, ShapeArray } from '@millwork-ts/core'
import { shapeField, valueField } from '@millwork-ts/warp-drive'
import { modelSchema, shape, shapeArray, value } from '@millwork-ts/warp-drive/legacy'
import { withDefaults as polarisDefaults } from '@warp-drive/core/reactive'
import type { Type } from '@warp-drive/core/types/symbols'
import { withDefaults } from '@warp-drive/legacy/model/migration-support'
import { Address, Bank, Card, LineItem } from 'example-ember-app/shapes'

// The class form. A legacy Model attribute cannot hold a shape, so the decorators make a
// legacy-mode schema: the record is editable with no checkout (ADR 0003).
class OrderFields {
  @value() declare customer: string
  @value('money', { wire: 'decimal' }) declare total: Money
  @shape(Address) declare shipTo: Address
  @shapeArray(LineItem, { key: 'sku' }) declare items: ShapeArray<LineItem>
  @shape({ card: Card, bank: Bank }) declare payment: Card | Bank | undefined
}

export const OrderSchema = withDefaults(modelSchema('order', OrderFields))

export interface Order extends OrderFields {
  id: string
  hasDirtyAttributes: boolean
  rollbackAttributes(): void
  [Type]: 'order'
}

// The JSON form, for a Polaris record: edits go through `checkout`.
export const InvoiceSchema = polarisDefaults({
  type: 'invoice',
  fields: [valueField('total', 'money', { wire: 'decimal' }), shapeField('billTo', Address)],
})

export interface Invoice {
  id: string
  total: Money
  billTo: Address
  [Type]: 'invoice'
}
