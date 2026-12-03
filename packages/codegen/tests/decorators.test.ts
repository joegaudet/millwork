import { describe, expect, test } from 'vitest'

import { generate } from '../src/generate.js'
import { fixture } from './helpers.js'

const run = (file: string, decorators?: 'legacy') =>
  generate(
    {
      source: { path: file },
      dates: '@millwork-ts/temporal',
      scalars: { DateTime: 'datetime', Money: 'money' },
      ...(decorators ? { decorators } : {}),
    },
    { read: fixture, format: text => text, warn: () => {} },
  )

describe('decorators: legacy (Ember apps)', () => {
  test('shape and enum fields use declare, not accessor', async () => {
    const files = await run('orders.openapi.yaml', 'legacy')
    const structures = files.get('structures.ts')!
    expect(structures).toContain(
      "@field(undefined, { rules: { pattern: '^[0-9]{5}$' } }) declare zip: string",
    )
    expect(structures).toContain('declare message: string | undefined')
    expect(structures).not.toContain('accessor ')
    expect(files.get('enums.ts')).toContain('@is() declare isPending: boolean')
  })

  test('the mocks are http handlers, with no decorators', async () => {
    const mocks = (await run('orders.openapi.yaml', 'legacy')).get('mocks.ts')!
    expect(mocks).toContain(
      "http.get('/orders/:id', ({ params, state }: MockRequest<{ id: string }, MockState>) =>",
    )
    expect(mocks).not.toMatch(/@(Api|Get|Post)\(/)
    expect(mocks).toContain('export const harnesses = [')
  })

  test('the GraphQL mock is one http handler too', async () => {
    const mocks = (await run('orders.graphql', 'legacy')).get('mocks.ts')!
    expect(mocks).toContain("http.post('/graphql', async ({ body, state }")
    expect(mocks).not.toContain('@Post(')
  })

  test('the default is standard decorators', async () => {
    const files = await run('orders.openapi.yaml')
    expect(files.get('structures.ts')).toContain('accessor zip!: string')
    expect(files.get('mocks.ts')).toContain("@Get('/orders/:id')")
  })
})
