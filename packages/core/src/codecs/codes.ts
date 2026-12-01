import { defineStringCodec, fail } from '../internal.js'
import { currencyExponent } from '../money.js'

const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
const languages = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' })
const currencies = new Set(Intl.supportedValuesOf('currency'))

/** The `country` codec: an ISO 3166-1 alpha-2 code, upper case. `Intl` checks it. */
export const country = defineStringCodec('country', raw => {
  const code = raw.toUpperCase()
  return /^[A-Z]{2}$/.test(code) && code !== 'ZZ' && regions.of(code)
    ? code
    : fail('country: not an ISO 3166-1 alpha-2 code')
})

/** The `currency-code` codec: an ISO 4217 code, upper case. `Intl` or the money table checks it. */
export const currencyCode = defineStringCodec('currency-code', raw => {
  const code = raw.toUpperCase()
  return /^[A-Z]{3}$/.test(code) && (currencies.has(code) || currencyExponent(code) !== undefined)
    ? code
    : fail('currency-code: not an ISO 4217 code')
})

/** The `language` codec: an ISO 639 language code with no subtags, lower case. */
export const language = defineStringCodec('language', raw => {
  const code = raw.toLowerCase()
  return /^[a-z]{2,3}$/.test(code) && languages.of(code)
    ? code
    : fail('language: not an ISO 639 code')
})

/** The `locale` codec: a BCP 47 tag in its canonical form, through `Intl.getCanonicalLocales`. */
export const locale = defineStringCodec(
  'locale',
  raw => Intl.getCanonicalLocales(raw)[0] ?? fail('locale: empty'),
)

/** The `time-zone` codec: an IANA time zone ID. `Intl.DateTimeFormat` checks it and fixes the case. */
export const timeZone = defineStringCodec('time-zone', raw => {
  if (raw === '') fail('time-zone: empty')
  return new Intl.DateTimeFormat('en', { timeZone: raw }).resolvedOptions().timeZone
})
