// Every `@ts-expect-error` below is an assertion: `pnpm typecheck` fails if the line compiles.
import type { attr } from '@warp-drive/legacy/model'
import { expect, test } from 'vitest'

import type { MoneyTransform, Transforms } from '../src/legacy.js'

declare const typedAttr: typeof attr

// Never called: the type checker reads it, the test runner does not.
function declarations() {
  typedAttr<MoneyTransform>('money', { wire: 'decimal' })
  typedAttr<InstanceType<Transforms['decimal']>>('decimal', { scale: 2 })
  // @ts-expect-error the transform name is `money`
  typedAttr<MoneyTransform>('decimal', { wire: 'decimal' })
  // @ts-expect-error `cents` is not a money wire form
  typedAttr<MoneyTransform>('money', { wire: 'cents' })
}

test('the attr types are checked by pnpm typecheck', () => {
  expect(declarations).toBeTypeOf('function')
})
