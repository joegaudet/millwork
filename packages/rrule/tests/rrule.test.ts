import { expect, test } from 'vitest'

import { codecs, rrule, RRule, RRuleSet } from '../src/index.js'
import { conformance } from '../../core/tests/conformance.js'

test('rrule reads a rule with a DTSTART line', () => {
  const rule = rrule.hydrate('DTSTART:20240101T090000Z\nRRULE:FREQ=DAILY;COUNT=3')!
  expect(rule).toBeInstanceOf(RRule)
  expect(rule.all().map(date => date.toISOString())).toEqual([
    '2024-01-01T09:00:00.000Z',
    '2024-01-02T09:00:00.000Z',
    '2024-01-03T09:00:00.000Z',
  ])
})

test('rrule reads a rule with no DTSTART line, and writes the RRULE: prefix', () => {
  const rule = rrule.hydrate('FREQ=WEEKLY;BYDAY=MO,WE')!
  expect(rule).toBeInstanceOf(RRule)
  expect(rrule.serialize(rule)).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,WE')
})

test('rrule reads EXDATE lines into an RRuleSet', () => {
  const raw = 'DTSTART:20240101T090000Z\nRRULE:FREQ=DAILY;COUNT=3\nEXDATE:20240102T090000Z'
  const set = rrule.hydrate(raw)!
  expect(set).toBeInstanceOf(RRuleSet)
  expect(set.all()).toHaveLength(2)
  expect(rrule.serialize(set)).toBe(raw)
})

test('rrule equals compares the string form', () => {
  const a = rrule.hydrate('FREQ=DAILY;COUNT=3')!
  expect(rrule.equals(a, rrule.hydrate('RRULE:FREQ=DAILY;COUNT=3')!)).toBe(true)
  expect(rrule.equals(a, rrule.hydrate('FREQ=DAILY;COUNT=4')!)).toBe(false)
})

test('rrule is in the codecs record', () => {
  expect(codecs.rrule).toBe(rrule)
})

conformance(rrule, {
  samples: [
    { raw: 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE' },
    { raw: 'FREQ=MONTHLY;BYMONTHDAY=1,15', canonical: 'RRULE:FREQ=MONTHLY;BYMONTHDAY=1,15' },
    { raw: 'DTSTART:20240101T090000Z\nRRULE:FREQ=DAILY;INTERVAL=2;COUNT=5' },
    { raw: 'DTSTART;TZID=America/New_York:20240101T090000\nRRULE:FREQ=DAILY;COUNT=2' },
    { raw: 'DTSTART:20240101T090000Z\nRRULE:FREQ=DAILY;COUNT=5\nEXDATE:20240102T090000Z' },
  ],
  bad: [
    '',
    'garbage',
    'FREQ=NOPE',
    'FREQ=WEEKLY;BYDAY=XX',
    'FREQ=DAILY;COUNT=abc',
    'FREQ=DAILY;BYHOUR=zz',
    'RRULE:',
    5,
  ],
  // RRule and RRuleSet keep a cache and lists in the instance, and RRuleSet setters write to
  // it. A freeze breaks them, so the codec does not freeze these values.
  frozen: false,
})
