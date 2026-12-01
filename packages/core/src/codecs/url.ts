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
  /** The base for a relative raw URL. */
  base?: string
}

/** The `url` codec: a string to a `FrozenURL`. `equals` compares `href`. */
export const url = defineCodec<string, URL, UrlOptions | undefined>({
  name: 'url',
  isValue: (input): input is URL => input instanceof URL,
  equals: (a, b) => a.href === b.href,
  parse: (raw, options) =>
    is.string(raw) ? new FrozenURL(raw, options?.base) : fail('url: not a string'),
  format: value => value.href,
})
