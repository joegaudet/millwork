import { expect, test } from 'vitest'

import { i18nText, type I18nText } from '../src/index.js'
import { conformance } from './conformance.js'

test('i18n-text finds the text for a locale with a fallback chain', () => {
  const text = i18nText.hydrate({ en: 'Hello', fr: 'Bonjour', 'fr-CA': 'Allô' }) as I18nText
  expect(text.for('fr-CA')).toBe('Allô')
  expect(text.for('fr-FR')).toBe('Bonjour')
  expect(text.for('de', ['en'])).toBe('Hello')
  expect(text.for('de')).toBeUndefined()
  expect(text.locales).toEqual(['en', 'fr', 'fr-CA'])
  expect(Object.isFrozen(text)).toBe(true)
})

conformance(i18nText, {
  samples: [
    { raw: { en: 'Hello', fr: 'Bonjour' } },
    { raw: { 'en-us': 'Hi' }, canonical: { 'en-US': 'Hi' } },
    { raw: {} },
  ],
  bad: [{ en: 1 }, { en_US: 'x' }, 'Hello', ['en']],
})
