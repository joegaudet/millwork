import { expect, test } from 'vitest'

import { Shape, field, money, toStandardSchema } from '../src/index.js'

// The examples in docs/site/guide/index.html and packages/core/README.md show this output.
// If a result changes, change the docs.
class Address extends Shape {
  static override type = 'address-docs'

  @field accessor city!: string
  @field accessor zip!: string
}

test('the docs example for a codec shows the real issue', async () => {
  const total = toStandardSchema(money, { wire: 'decimal' })
  expect(await total['~standard'].validate({ amount: 'x', currency: 'USD' })).toEqual({
    issues: [{ message: '[millwork] money: not a decimal: "x"' }],
  })
})

test('the docs example for a shape class shows the real issue', async () => {
  const address = toStandardSchema(Address)
  expect(await address['~standard'].validate({ city: 'Toronto' })).toEqual({
    issues: [{ message: '[millwork] zip: required', path: ['zip'] }],
  })
  const ok = await address['~standard'].validate({ city: 'Toronto', zip: 'M5V' })
  expect('value' in ok && ok.value).toBeInstanceOf(Address)
})
