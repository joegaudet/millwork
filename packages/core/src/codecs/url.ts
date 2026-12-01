import is from '@sindresorhus/is'

import { defineCodec } from '../codec.js'
import { fail } from '../internal.js'

/**
 * A `URL` that cannot change. Each setter throws a `TypeError`. `searchParams` gives a copy,
 * so a change to it has no effect on the URL.
 */
export class FrozenURL extends URL {
  constructor(url: string | URL, base?: string | URL) {
    super(url, base)
    Object.freeze(this)
  }
}

const PARTS = [
  'hash',
  'host',
  'hostname',
  'href',
  'password',
  'pathname',
  'port',
  'protocol',
  'search',
  'username',
] as const

for (const key of PARTS) {
  Object.defineProperty(FrozenURL.prototype, key, {
    configurable: true,
    get(this: URL) {
      return Reflect.get(URL.prototype, key, this) as string
    },
    set() {
      throw new TypeError(`[millwork] url: the URL is immutable; set a new value, not ${key}`)
    },
  })
}
Object.defineProperty(FrozenURL.prototype, 'searchParams', {
  configurable: true,
  get(this: URL) {
    return new URLSearchParams(this.search)
  },
})

/** Options of the `url` codec. */
export interface UrlOptions {
  /** The base for a relative raw URL. The codec checks the protocol after it resolves the URL. */
  base?: string
  /**
   * The protocols that hydrate accepts, with the colon: `['https:']`. A URL with another
   * protocol is bad input. `'*'` accepts all protocols. The default is `DEFAULT_URL_PROTOCOLS`.
   */
  protocols?: readonly string[] | '*'
}

/**
 * The protocols that the `url` codec accepts by default: `http:`, `https:`, `mailto:` and
 * `tel:`. `javascript:` and `data:` URLs are not safe to put in a link, so they are bad input.
 */
export const DEFAULT_URL_PROTOCOLS: readonly string[] = Object.freeze([
  'http:',
  'https:',
  'mailto:',
  'tel:',
])

/**
 * The `url` codec: a string to a `FrozenURL`. `equals` compares `href`. By default, only
 * `DEFAULT_URL_PROTOCOLS` are accepted: set the `protocols` option to change them.
 */
export const url = defineCodec<string, URL, UrlOptions | undefined>({
  name: 'url',
  isValue: (input): input is URL => input instanceof URL,
  equals: (a, b) => a.href === b.href,
  parse(raw, options) {
    if (!is.string(raw)) fail('url: not a string')
    const value = new FrozenURL(raw, options?.base)
    const protocols = options?.protocols ?? DEFAULT_URL_PROTOCOLS
    if (protocols !== '*' && !protocols.includes(value.protocol)) {
      fail(`url: the protocol ${value.protocol} is not allowed`)
    }
    return value
  },
  format: value => value.href,
})
