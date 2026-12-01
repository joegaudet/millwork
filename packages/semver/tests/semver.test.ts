import { expect, test } from 'vitest'

import { codecs, semver, SemVer } from '../src/index.js'
import { conformance } from '../../core/tests/conformance.js'

test('semver hydrates a frozen SemVer', () => {
  const v = semver.hydrate('1.2.3-beta.1')!
  expect(v).toBeInstanceOf(SemVer)
  expect(v.major).toBe(1)
  expect(v.prerelease).toEqual(['beta', 1])
  expect(Object.isFrozen(v)).toBe(true)
  // `inc` changes the instance in place, so a frozen value throws.
  expect(() => v.inc('patch')).toThrow(TypeError)
})

test('semver equals ignores build metadata', () => {
  const a = semver.hydrate('1.2.3+build.1')!
  expect(semver.equals(a, semver.hydrate('1.2.3+build.2')!)).toBe(true)
  expect(semver.equals(a, semver.hydrate('1.2.4')!)).toBe(false)
})

test('semver keeps build metadata on write', () => {
  expect(semver.serialize(semver.hydrate('1.2.3-rc.1+sha.abc'))).toBe('1.2.3-rc.1+sha.abc')
})

test('semver option loose reads loose forms', () => {
  expect(semver.hydrate('=1.2.3')).toBeUndefined()
  expect(semver.serialize(semver.hydrate('=1.2.3', { loose: true }))).toBe('1.2.3')
})

test('semver is in the codecs record', () => {
  expect(codecs.semver).toBe(semver)
})

conformance(semver, {
  samples: [
    { raw: '1.2.3' },
    { raw: '1.2.3-beta.1' },
    { raw: '0.0.1-alpha+exp.sha.5114f85' },
    { raw: 'v1.2.3', canonical: '1.2.3' },
    { raw: '01.2.3', options: { loose: true }, canonical: '1.2.3' },
  ],
  bad: ['1.2', 'abc', '', '01.2.3', '=1.2.3', 123, {}],
})
