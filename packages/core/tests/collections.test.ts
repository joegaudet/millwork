import { expect, test } from 'vitest'

import { decimal, mapOf, numberString, setOf, Decimal } from '../src/index.js'
import { conformance } from './conformance.js'

const numbers = setOf(numberString)
const decimals = mapOf(decimal)

test('setOf gives a Set that cannot change, with duplicates removed by equals', () => {
  const set = setOf(decimal).hydrate(['1.5', '1.50', '2']) as Set<Decimal>
  expect(set.size).toBe(2)
  expect(() => set.add(Decimal.from('3'))).toThrow(TypeError)
  expect(() => set.clear()).toThrow(TypeError)
  expect(numbers.equals(numbers.hydrate(['1', '2'])!, numbers.hydrate(['2', '1'])!)).toBe(true)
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
