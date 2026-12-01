import { afterEach, expect, test, vi } from 'vitest'

import { arrayOf, defineCodec, nullable, onInvalid } from '../src/index.js'

// A small codec for the contract tests: "3" <-> 3.
const count = defineCodec<string, number>({
  name: 'count',
  parse: raw => {
    const n = Number.parseInt(raw, 10)
    if (!Number.isInteger(n) || String(n) !== raw) throw new TypeError(`not a count: ${raw}`)
    return n
  },
  format: value => String(value),
  isValue: (input): input is number => Number.isInteger(input),
})

afterEach(() => onInvalid(undefined))

test('a codec hydrates a raw value and serializes it back', () => {
  expect(count.name).toBe('count')
  expect(count.hydrate('3')).toBe(3)
  expect(count.serialize(3)).toBe('3')
})

test('null and undefined hydrate to undefined and serialize to null', () => {
  expect(count.hydrate(null)).toBeUndefined()
  expect(count.hydrate(undefined)).toBeUndefined()
  expect(count.serialize(null)).toBeNull()
  expect(count.serialize(undefined)).toBeNull()
})

test('bad wire data hydrates to undefined and reports it, without a throw', () => {
  const report = vi.fn()
  onInvalid(report)
  expect(count.hydrate('three')).toBeUndefined()
  expect(report).toHaveBeenCalledWith(
    expect.objectContaining({ codec: 'count', raw: 'three', error: expect.any(TypeError) }),
  )
})

test('the default report is one console warning for each codec and raw value', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  count.hydrate('x1')
  count.hydrate('x1')
  count.hydrate('x2')
  expect(warn).toHaveBeenCalledTimes(2)
  warn.mockRestore()
})

test('the default report forgets old raw values after 1000, so its memory stays small', () => {
  onInvalid(undefined)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  for (let i = 0; i <= 1000; i++) count.hydrate(`cap${i}`)
  count.hydrate('cap0')
  expect(warn).toHaveBeenCalledTimes(1002)
  warn.mockRestore()
})

test('serialize is strict: a value of the wrong type throws', () => {
  expect(() => count.serialize('3' as unknown as number)).toThrow(TypeError)
})

test('equals defaults to Object.is and can be given', () => {
  expect(count.equals(3, 3)).toBe(true)
  expect(count.equals(3, 4)).toBe(false)
  const loose = defineCodec<string, { n: number }>({
    name: 'boxed',
    parse: raw => ({ n: Number(raw) }),
    format: value => String(value.n),
    isValue: (input): input is { n: number } => typeof input === 'object' && input !== null,
    equals: (a, b) => a.n === b.n,
  })
  expect(loose.equals({ n: 1 }, { n: 1 })).toBe(true)
})

test('options reach parse and format', () => {
  const scaled = defineCodec<number, number, { factor: number }>({
    name: 'scaled',
    parse: (raw, options) => raw / options.factor,
    format: (value, options) => value * options.factor,
    isValue: (input): input is number => typeof input === 'number',
  })
  expect(scaled.hydrate(500, { factor: 100 })).toBe(5)
  expect(scaled.serialize(5, { factor: 100 })).toBe(500)
})

test('hydrated object values are frozen', () => {
  const box = defineCodec<string, { n: number }>({
    name: 'box',
    parse: raw => ({ n: Number(raw) }),
    format: value => String(value.n),
    isValue: (input): input is { n: number } => typeof input === 'object' && input !== null,
  })
  expect(Object.isFrozen(box.hydrate('1'))).toBe(true)
})

test('arrayOf maps each element and keeps bad elements as undefined', () => {
  onInvalid(() => {})
  const counts = arrayOf(count)
  expect(counts.name).toBe('array:count')
  expect(counts.hydrate(['1', 'x', '3'])).toEqual([1, undefined, 3])
  expect(counts.serialize([1, 2])).toEqual(['1', '2'])
  expect(counts.equals([1, 2], [1, 2])).toBe(true)
  expect(counts.equals([1, 2], [2, 1])).toBe(false)
  expect(Object.isFrozen(counts.hydrate(['1']))).toBe(true)
})

test('nullable keeps null as null in both directions', () => {
  const maybe = nullable(count)
  expect(maybe.hydrate(null)).toBeNull()
  expect(maybe.serialize(null)).toBeNull()
  expect(maybe.hydrate('2')).toBe(2)
  expect(maybe.equals(null, null)).toBe(true)
  expect(maybe.equals(null, 1)).toBe(false)
})

test('parse is the strict, quiet path: it throws on bad input and reports nothing', () => {
  const report = vi.fn()
  onInvalid(report)
  expect(count.parse?.('4')).toBe(4)
  expect(() => count.parse?.('four')).toThrow(TypeError)
  expect(() => count.parse?.(null)).toThrow(TypeError)
  expect(report).not.toHaveBeenCalled()
})

test('arrayOf and nullable have a strict parse too', () => {
  expect(arrayOf(count).parse?.(['1', '2'])).toEqual([1, 2])
  expect(() => arrayOf(count).parse?.(['1', 'x'])).toThrow(TypeError)
  expect(nullable(count).parse?.(null)).toBeNull()
  expect(nullable(count).parse?.('5')).toBe(5)
})
