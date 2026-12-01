import { expect, test } from 'vitest'

import { country, currencyCode, language, locale, timeZone } from '../src/index.js'
import { conformance } from './conformance.js'

conformance(country, {
  samples: [{ raw: 'CA' }, { raw: 'us', canonical: 'US' }],
  bad: ['ZZ', 'XX', 'CAN', '419', 'C', 1],
})

conformance(currencyCode, {
  samples: [{ raw: 'USD' }, { raw: 'jpy', canonical: 'JPY' }, { raw: 'CHE' }],
  bad: ['ZZZ', 'US', 'DOLLARS', 1],
})

conformance(language, {
  samples: [{ raw: 'fr' }, { raw: 'EN', canonical: 'en' }, { raw: 'haw' }],
  bad: ['xx', 'en-US', 'english', '', 1],
})

conformance(locale, {
  samples: [{ raw: 'en-US' }, { raw: 'en-us', canonical: 'en-US' }, { raw: 'zh-Hant-TW' }],
  bad: ['en_US', '', 'not a locale', 1],
})

conformance(timeZone, {
  samples: [{ raw: 'America/Toronto' }, { raw: 'UTC' }],
  bad: ['Mars/Olympus', '', 'EST5EDT6', 1],
})

test('time-zone fixes the case of a zone name', () => {
  expect(timeZone.hydrate('america/toronto')).toBe('America/Toronto')
})
