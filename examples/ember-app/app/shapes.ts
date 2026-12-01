import { Shape, field } from '@millwork-ts/core'

/** A shape: a nested structure that the app edits in place, with change tracking. */
export class Address extends Shape {
  static override type = 'address'

  // Ember compiles decorators with legacy semantics, so the fields use `declare`.
  @field declare city: string
  @field declare zip: string
}

/** A member of a shape array. `sku` is its key. */
export class LineItem extends Shape {
  static override type = 'line-item'

  @field declare sku: string
  @field declare qty: number
}

/** The two classes of a polymorphic shape. The raw `$type` picks one. */
export class Card extends Shape {
  static override type = 'card'

  @field declare last4: string
}

export class Bank extends Shape {
  static override type = 'bank'

  @field declare iban: string
}
