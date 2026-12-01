import is from '@sindresorhus/is'

import { defineCodec } from '../codec.js'
import { fail } from '../internal.js'

/** A text in more than one language, keyed by BCP 47 locale. An `I18nText` is immutable. */
export class I18nText {
  readonly #texts: ReadonlyMap<string, string>

  /** Locale keys are put in their canonical form. A bad key or a value that is not a string throws. */
  constructor(texts: Readonly<Record<string, string>>) {
    this.#texts = new Map(
      Object.entries(texts).map(([key, text]) => {
        if (!is.string(text)) throw new TypeError(`i18n-text: the text for ${key} is not a string`)
        return [canonical(key) ?? fail(`i18n-text: not a locale: ${key}`), text]
      }),
    )
    Object.freeze(this)
  }

  /** The locales that have a text. */
  get locales(): string[] {
    return [...this.#texts.keys()]
  }

  /**
   * Gives the text for `locale`. It tries the locale, then each shorter parent (`fr-CA`, then
   * `fr`), then each fallback in the same way. It gives `undefined` when no locale matches.
   */
  for(locale: string, fallbacks: readonly string[] = []): string | undefined {
    for (const tag of [locale, ...fallbacks]) {
      const parts = (canonical(tag) ?? '').split('-')
      for (let size = parts.length; size > 0; size--) {
        const text = this.#texts.get(parts.slice(0, size).join('-'))
        if (!is.undefined(text)) return text
      }
    }
    return undefined
  }

  /** Gives the texts as a plain object. */
  toJSON(): Record<string, string> {
    return Object.fromEntries(this.#texts)
  }

  /** Returns `true` if both have the same texts for the same locales. */
  equals(other: I18nText): boolean {
    return (
      this.#texts.size === other.#texts.size &&
      [...this.#texts].every(([key, text]) => other.#texts.get(key) === text)
    )
  }
}

function canonical(tag: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(tag)[0]
  } catch {
    return undefined
  }
}

/** The `i18n-text` codec: `{ en: 'Hello', fr: 'Bonjour' }` to an `I18nText`. */
export const i18nText = defineCodec<Record<string, string>, I18nText>({
  name: 'i18n-text',
  isValue: (input): input is I18nText => input instanceof I18nText,
  equals: (a, b) => a.equals(b),
  parse: raw => (is.plainObject(raw) ? new I18nText(raw) : fail('i18n-text: not an object')),
  format: value => value.toJSON(),
})
