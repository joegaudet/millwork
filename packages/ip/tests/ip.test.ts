import { expect, test } from 'vitest'

import { cidr, codecs, ip, ipaddr } from '../src/index.js'
import { conformance } from '../../core/tests/conformance.js'

test('ip hydrates a frozen ipaddr.js address', () => {
  const v4 = ip.hydrate('192.168.0.1')!
  expect(v4).toBeInstanceOf(ipaddr.IPv4)
  expect(Object.isFrozen(v4)).toBe(true)
  expect(ip.hydrate('::1')).toBeInstanceOf(ipaddr.IPv6)
})

test('ip equals compares the normalized form', () => {
  expect(ip.equals(ip.hydrate('2001:DB8::1')!, ip.hydrate('2001:db8:0:0:0:0:0:1')!)).toBe(true)
  expect(ip.equals(ip.hydrate('10.0.0.1')!, ip.hydrate('10.0.0.2')!)).toBe(false)
  expect(ip.equals(ip.hydrate('::ffff:10.0.0.1')!, ip.hydrate('10.0.0.1')!)).toBe(false)
})

test('ip option unmapIPv4 reads and writes an IPv4-mapped IPv6 address as IPv4', () => {
  const value = ip.hydrate('::ffff:192.168.0.1', { unmapIPv4: true })!
  expect(value).toBeInstanceOf(ipaddr.IPv4)
  expect(ip.serialize(value)).toBe('192.168.0.1')
  expect(ip.serialize(ip.hydrate('::ffff:192.168.0.1'))).toBe('::ffff:c0a8:1')
})

test('ip rejects short, octal and hex IPv4 forms', () => {
  for (const raw of ['127.1', '0x7f.0.0.1', '0177.0.0.1', '2130706433']) {
    expect(ip.hydrate(raw)).toBeUndefined()
  }
})

test('cidr hydrates a frozen address and prefix with contains', () => {
  const range = cidr.hydrate('10.0.0.0/8')!
  expect(Object.isFrozen(range)).toBe(true)
  expect(Object.isFrozen(range.address)).toBe(true)
  expect(range.prefix).toBe(8)
  expect(range.contains('10.2.3.4')).toBe(true)
  expect(range.contains(ip.hydrate('11.0.0.1')!)).toBe(false)
  // A different address kind or a bad address is not in the range. It does not throw.
  expect(range.contains('::1')).toBe(false)
  expect(range.contains('not an ip')).toBe(false)
  expect(cidr.hydrate('2001:db8::/32')!.contains('2001:db8::1')).toBe(true)
})

test('cidr keeps host bits as the server sent them', () => {
  expect(cidr.serialize(cidr.hydrate('10.1.2.3/8'))).toBe('10.1.2.3/8')
})

test('cidr equals compares address and prefix', () => {
  expect(cidr.equals(cidr.hydrate('2001:DB8::/32')!, cidr.hydrate('2001:db8::0/32')!)).toBe(true)
  expect(cidr.equals(cidr.hydrate('10.0.0.0/8')!, cidr.hydrate('10.0.0.0/16')!)).toBe(false)
})

test('ip and cidr are in the codecs record', () => {
  expect(codecs.ip).toBe(ip)
  expect(codecs.cidr).toBe(cidr)
})

conformance(ip, {
  samples: [
    { raw: '192.168.0.1' },
    { raw: '::1' },
    { raw: '2001:DB8::0:1', canonical: '2001:db8::1' },
    { raw: 'fe80::1%eth0' },
    { raw: '::ffff:192.168.0.1', options: { unmapIPv4: true }, canonical: '192.168.0.1' },
  ],
  bad: ['', '256.0.0.1', '127.1', '1.2.3', 'abc', '::g', '10.0.0.0/8', 5, {}],
})

conformance(cidr, {
  samples: [
    { raw: '10.0.0.0/8' },
    { raw: '192.168.1.0/24' },
    { raw: '2001:DB8::/32', canonical: '2001:db8::/32' },
  ],
  bad: ['', '10.0.0.0', '10.0.0.0/33', '10.1/8', '::/129', 'abc/8', 5, {}],
})

test('ip option unmapIPv4 also writes a mapped value that the app made as IPv4', () => {
  const mapped = ipaddr.IPv6.parse('::ffff:10.0.0.1')
  expect(ip.serialize(mapped, { unmapIPv4: true })).toBe('10.0.0.1')
  expect(ip.serialize(mapped)).toBe('::ffff:a00:1')
})
