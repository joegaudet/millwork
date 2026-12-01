import { expect, test } from 'vitest'

import { bigint, decimal, mapOf, numberString, setOf, uuid, Decimal } from '../src/index.js'
import { conformance } from './conformance.js'
import { withinCpu } from './cpu-time.js'

const numbers = setOf(numberString)
const decimals = mapOf(decimal)

test('setOf gives a Set that cannot change, with duplicates removed by equals', () => {
  const set = setOf(decimal).hydrate(['1.5', '1.50', '2']) as Set<Decimal>
  expect(set.size).toBe(2)
  expect(() => set.add(Decimal.from('3'))).toThrow(TypeError)
  expect(() => set.clear()).toThrow(TypeError)
  expect(numbers.equals(numbers.hydrate(['1', '2'])!, numbers.hydrate(['2', '1'])!)).toBe(true)
})

test('setOf removes duplicates and compares in O(n) when the codec has a key', () => {
  const ids = Array.from(
    { length: 20_000 },
    (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  )
  const set = withinCpu(500, () => setOf(uuid).hydrate([...ids, ids[0]!.toUpperCase()]))
  expect(set?.size).toBe(20_000)
  const again = setOf(uuid).hydrate([...ids].reverse())!
  expect(withinCpu(500, () => setOf(uuid).equals(set!, again))).toBe(true)
  const numbers = Array.from({ length: 20_000 }, (_, i) => i)
  expect(withinCpu(500, () => setOf(bigint).hydrate([...numbers, 0]))?.size).toBe(20_000)
})

test('setOf with Object.is keeps NaN once', () => {
  expect(setOf(numberString).hydrate(['NaN', '1', 'NaN'])?.size).toBe(2)
})

test('mapOf reads an object or entries, and the Map cannot change', () => {
  const map = decimals.hydrate([['a', '1.5']]) as Map<string, Decimal>
  expect(map.get('a')?.toString()).toBe('1.5')
  expect(() => map.set('b', Decimal.from('1'))).toThrow(TypeError)
  expect(() => map.delete('a')).toThrow(TypeError)
})

conformance(numbers, {
  samples: [{ raw: ['1', '2'] }, { raw: [] }, { raw: ['1', '1'], canonical: ['1'] }],
  bad: [['1', 'x'], 'abc', { a: 1 }],
})

conformance(decimals, {
  samples: [
    { raw: { a: '1.50', b: '2' } },
    { raw: [['a', '1']], canonical: { a: '1' } },
    { raw: [['a', '1']], options: { wire: 'entries' } },
  ],
  bad: [{ a: 'x' }, [['a']], [[1, '1']], 'abc'],
})
