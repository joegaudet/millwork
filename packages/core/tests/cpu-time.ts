import { expect } from 'vitest'

/**
 * Runs `run` and checks that it used less than `limit` ms of CPU time. CPU time, not wall
 * time: a busy machine does not make the test fail.
 */
export function withinCpu<T>(limit: number, run: () => T): T {
  const start = process.cpuUsage()
  const result = run()
  const { user, system } = process.cpuUsage(start)
  expect((user + system) / 1000, String(run)).toBeLessThan(limit)
  return result
}
