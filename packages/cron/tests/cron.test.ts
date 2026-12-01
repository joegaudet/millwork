import { expect, test } from 'vitest'

import { codecs, cron } from '../src/index.js'
import { conformance } from '../../core/tests/conformance.js'

const from = new Date('2026-12-01T00:07:00Z')

test('cron hydrates a frozen value with the expression and the dialect', () => {
  const value = cron.hydrate('0 9 * * 1-5')!
  expect(value.expression).toBe('0 9 * * 1-5')
  expect(value.dialect).toBe('unix')
  expect(Object.isFrozen(value)).toBe(true)
})

test('cron next and nextRuns give the next run times', () => {
  // Every 15 minutes, so the result is the same in each time zone with a whole-hour offset.
  const value = cron.hydrate('*/15 * * * *')!
  expect(value.next(from)?.toISOString()).toBe('2026-12-01T00:15:00.000Z')
  expect(value.nextRuns(2, from).map(date => date.toISOString())).toEqual([
    '2026-12-01T00:15:00.000Z',
    '2026-12-01T00:30:00.000Z',
  ])
  expect(value.next()).toBeInstanceOf(Date)
})

test('cron dialect seconds needs 6 fields', () => {
  const value = cron.hydrate('30 */15 * * * *', { dialect: 'seconds' })!
  expect(value.dialect).toBe('seconds')
  expect(value.next(from)?.toISOString()).toBe('2026-12-01T00:15:30.000Z')
  expect(cron.hydrate('*/15 * * * *', { dialect: 'seconds' })).toBeUndefined()
  expect(cron.hydrate('30 */15 * * * *')).toBeUndefined()
})

test('cron equals compares the expression with normalized whitespace', () => {
  const a = cron.hydrate('0  9 * *\t1-5 ')!
  expect(a.expression).toBe('0 9 * * 1-5')
  expect(cron.equals(a, cron.hydrate('0 9 * * 1-5')!)).toBe(true)
  expect(cron.equals(a, cron.hydrate('0 10 * * 1-5')!)).toBe(false)
})

test('cron serialize throws a TypeError on a wrong value', () => {
  expect(() => cron.serialize({ expression: '* * * * *' } as never)).toThrow(TypeError)
})

test('cron is in the codecs record', () => {
  expect(codecs.cron).toBe(cron)
})

conformance(cron, {
  samples: [
    { raw: '0 9 * * 1-5' },
    { raw: '*/5 * * * *' },
    { raw: '0 9 * * MON-FRI' },
    { raw: ' 0   0 1 1 * ', canonical: '0 0 1 1 *' },
    { raw: '0 0 9 * * 1-5', options: { dialect: 'seconds' } },
  ],
  bad: ['', 'bad', '61 * * * *', '* * * *', '0 0 9 * * 1-5', '* * * * * * *', 5, {}],
})
