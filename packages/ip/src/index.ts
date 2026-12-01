import { defineCodec } from '@millwork-ts/core'
import ipaddr from 'ipaddr.js'

export { default as ipaddr } from 'ipaddr.js'

/** An IPv4 or IPv6 address of ipaddr.js. The codec freezes it. */
export type IpAddress = ipaddr.IPv4 | ipaddr.IPv6

/** Options of the `ip` codec. */
export interface IpOptions {
  /**
   * Read and write an IPv4-mapped IPv6 address (`::ffff:10.0.0.1`) as IPv4 (`10.0.0.1`).
   * The default is `false`: the address stays IPv6.
   */
  unmapIPv4?: boolean
}

/** A CIDR range. The value is a frozen plain object. */
export interface Cidr {
  readonly address: IpAddress
  readonly prefix: number
  /** Gives `true` when the address is in the range. A bad address or another kind gives `false`. */
  contains(address: IpAddress | string): boolean
}

const isString = (input: unknown): input is string => String(input) === input

// Only the four-part decimal IPv4 form. ipaddr.js also reads `127.1`, octal and hex forms,
// and different tools read those forms differently.
function parseAddress(raw: string): IpAddress {
  if (ipaddr.IPv4.isValidFourPartDecimal(raw)) return ipaddr.IPv4.parse(raw)
  if (ipaddr.IPv6.isValid(raw)) return ipaddr.IPv6.parse(raw)
  throw new TypeError(`not an IP address: ${raw}`)
}

function unmap(address: IpAddress, options: IpOptions | undefined): IpAddress {
  return options?.unmapIPv4 && address instanceof ipaddr.IPv6 && address.isIPv4MappedAddress()
    ? address.toIPv4Address()
    : address
}

const isAddress = (input: unknown): input is IpAddress =>
  input instanceof ipaddr.IPv4 || input instanceof ipaddr.IPv6

const sameAddress = (a: IpAddress, b: IpAddress) =>
  a.kind() === b.kind() && a.toNormalizedString() === b.toNormalizedString()

/**
 * The `ip` codec: `"192.168.0.1"` or `"::1"` to a frozen ipaddr.js `IPv4` or `IPv6`. IPv6 is
 * written in the short RFC 5952 form. `equals` compares the kind and the normalized form.
 */
export const ip = defineCodec<string, IpAddress, IpOptions | undefined>({
  name: 'ip',
  isValue: isAddress,
  equals: sameAddress,
  parse(raw, options) {
    if (!isString(raw)) throw new TypeError('ip: not a string')
    return Object.freeze(unmap(parseAddress(raw), options))
  },
  format: (value, options) => unmap(value, options).toString(),
})

const cidrs = new WeakSet<object>()

function makeCidr(address: IpAddress, prefix: number): Cidr {
  const value: Cidr = Object.freeze({
    address: Object.freeze(address),
    prefix,
    contains(other: IpAddress | string): boolean {
      try {
        const candidate = isString(other) ? parseAddress(other) : other
        return candidate.kind() === address.kind() && candidate.match(address, prefix)
      } catch {
        return false
      }
    },
  })
  cidrs.add(value)
  return value
}

/**
 * The `cidr` codec: `"10.0.0.0/8"` to a frozen `{ address, prefix, contains }`. The address
 * keeps host bits as the server sent them (`10.1.2.3/8` stays `10.1.2.3/8`).
 */
export const cidr = defineCodec<string, Cidr>({
  name: 'cidr',
  isValue: (input): input is Cidr => input instanceof Object && cidrs.has(input),
  equals: (a, b) => a.prefix === b.prefix && sameAddress(a.address, b.address),
  parse(raw) {
    if (!isString(raw)) throw new TypeError('cidr: not a string')
    const valid = ipaddr.IPv4.isValidCIDRFourPartDecimal(raw) || ipaddr.IPv6.isValidCIDR(raw)
    if (!valid) throw new TypeError(`cidr: not a CIDR range: ${raw}`)
    const [address, prefix] = ipaddr.parseCIDR(raw)
    return makeCidr(address, prefix)
  },
  format: value => `${value.address.toString()}/${value.prefix}`,
})

/** The codecs of this package, keyed by name. */
export const codecs = Object.freeze({ ip, cidr })
