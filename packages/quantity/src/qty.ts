import QtyLib from 'js-quantities'

/** The part of a js-quantities `Qty` that Millwork uses and types. Each method gives a new `Qty`. */
export interface Qty {
  readonly scalar: number
  readonly baseScalar: number
  /** Gives the unit as text, for example `m/s`. */
  units(): string
  /** Returns `true` if the unit is a base unit. */
  isBase(): boolean
  /** Returns `true` if the other quantity can convert to this unit. */
  isCompatible(other: Qty | string): boolean
  /** Returns `true` if both quantities are equal after conversion to base units. */
  eq(other: Qty): boolean
  /** Converts to a unit, or to the unit of another quantity. */
  to(unit: string | Qty): Qty
  /** Converts to base units. */
  toBase(): Qty
  /** Adds a compatible quantity. */
  add(other: Qty | string): Qty
  /** Subtracts a compatible quantity. */
  sub(other: Qty | string): Qty
  /** Multiplies by a quantity or a number. */
  mul(other: Qty | number | string): Qty
  /** Divides by a quantity or a number. */
  div(other: Qty | number | string): Qty
  /** Writes the quantity as text. With a unit, it converts to that unit first. */
  format(unit?: string): string
  /** Writes the quantity as text. A unit or a number of decimals changes the output. */
  toString(unit?: string | number): string
}

/** The js-quantities `Qty` function, typed. */
export interface QtyFactory {
  (value: number, unit?: string): Qty
  (text: string): Qty
  readonly prototype: Qty
}

/** The js-quantities `Qty` function. */
export const Qty = QtyLib as QtyFactory
