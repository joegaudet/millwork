import { constructFromSymbol } from 'date-fns/constants'

type Method = (this: Date, ...args: unknown[]) => unknown

const SETTERS = Object.getOwnPropertyNames(Date.prototype).filter(name => name.startsWith('set'))

/**
 * Makes each `set…` method of a Date subclass throw on a frozen instance. A plain freeze does
 * not stop the setters, because a Date keeps its time in an internal slot.
 */
export function lockSetters(prototype: object, base: object): void {
  for (const name of SETTERS) {
    const original = (base as Record<string, Method>)[name]
    if (!original) continue
    Object.defineProperty(prototype, name, {
      configurable: true,
      writable: true,
      value(this: Date, ...args: unknown[]) {
        if (Object.isFrozen(this)) {
          throw new TypeError(
            `[millwork] a hydrated date is read-only, so ${name} cannot change it`,
          )
        }
        return original.apply(this, args)
      },
    })
  }
}

/**
 * The `Date` that the codecs give. It is frozen, and each setter throws. date-fns functions
 * (`addDays`, `startOfMonth` and others) give a plain, mutable `Date` back.
 */
export class FrozenDate extends Date {
  /** Lets date-fns make a new plain `Date` from a value, a number or a string. */
  [constructFromSymbol](value: Date | number | string): Date {
    return new Date(value instanceof Date ? value.getTime() : value)
  }
}
lockSetters(FrozenDate.prototype, Date.prototype)

/** `true` for a `Date` that holds a time (not `Invalid Date`). */
export const isValidDate = (input: unknown): input is Date =>
  input instanceof Date && !Number.isNaN(input.getTime())

/** Freezes a new date and throws on `Invalid Date`. */
export function frozen<D extends Date>(value: D): D {
  if (Number.isNaN(value.getTime())) throw new RangeError('not a valid date')
  return Object.freeze(value)
}

/** RFC 3339 in UTC with no zeros at the end of the fraction: `2026-12-01T19:30:00.12Z`. */
export const instantText = (value: Date): string => value.toISOString().replace(/\.?0+Z$/, 'Z')
