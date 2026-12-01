import QtyLib from 'js-quantities'

/** The part of a js-quantities `Qty` that Millwork uses and types. Each method gives a new `Qty`. */
export interface Qty {
  readonly scalar: number
  readonly baseScalar: number
  units(): string
  isBase(): boolean
  isCompatible(other: Qty | string): boolean
  eq(other: Qty): boolean
  to(unit: string | Qty): Qty
  toBase(): Qty
  add(other: Qty | string): Qty
  sub(other: Qty | string): Qty
  mul(other: Qty | number | string): Qty
  div(other: Qty | number | string): Qty
  format(unit?: string): string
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
