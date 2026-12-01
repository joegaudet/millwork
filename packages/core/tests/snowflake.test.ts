import { expect, test } from 'vitest'

import { DISCORD_EPOCH, snowflake, snowflakeTime } from '../src/index.js'
import { conformance } from './conformance.js'

test('snowflake reads a 64-bit id, and snowflakeTime reads its time', () => {
  const id = snowflake.hydrate('175928847299117063') as bigint
  expect(id).toBe(175928847299117063n)
  expect(snowflakeTime(id, DISCORD_EPOCH)).toBe(1462015105796)
  expect(snowflakeTime(1n << 22n)).toBe(1288834974658)
})

conformance(snowflake, {
  samples: [{ raw: '175928847299117063' }, { raw: '0' }],
  bad: ['-1', '18446744073709551616', '1.5', 'abc', 2 ** 60],
})
