---
name: millwork-codegen
description: Generate WarpDrive schemas, Millwork shapes and values, Real Enums classes, Formwright validators and Harnessed mocks from one OpenAPI, JSON:API or GraphQL contract with millwork-codegen. Use when an app has an API contract, when the contract changes, or when CI must check the generated code.
---

# Millwork codegen

`millwork-codegen` (`@millwork-ts/codegen`) reads one contract: OpenAPI 3.0 or 3.1, JSON:API, or
GraphQL. It writes the typed parts of the app from it.

Guide: https://ember-workbench.dev/millwork/codegen/

## Install

```bash
pnpm add -D @millwork-ts/codegen
pnpm add @millwork-ts/core @millwork-ts/warp-drive @millwork-ts/contract @real-enums/core
pnpm add -D @harnessed-ts/mock   # the mocks
pnpm add -D graphql              # GraphQL contracts only
```

## Configure

```ts
// millwork.config.ts
import { defineConfig } from '@millwork-ts/codegen'

export default defineConfig({
  source: { path: 'api/openapi.yaml' }, // or a JSON:API or .graphql contract
  out: 'app/generated',
  dates: '@millwork-ts/temporal',
  decorators: 'legacy', // Ember apps
})
```

- `dates` has no default. Set it to the Millwork date package of the app.
- Ember compiles legacy decorators, so set `decorators: 'legacy'` in an Ember app.
- `targets` picks the emitters. The default is all five: `warp-drive`, `millwork`,
  `real-enums`, `formwright`, `harnessed`.
- `scalars` maps GraphQL custom scalars to codecs: `{ DateTime: 'datetime' }`.
- `codecs`, `classify` and `extend` change one field, one type or one class.
- A TypeScript config needs Node 22.18 or later. Else use `millwork.config.mjs` or `.json`.

## Run

```bash
npx millwork-codegen            # write the files
npx millwork-codegen --check    # in CI: fail when a file differs from the contract
npx millwork-codegen --watch    # write again when the contract changes
npx millwork-codegen explain    # show how each type was classified, and why
```

- Do not edit a generated file. Each one starts with a "do not edit" line. Change the contract
  or the config, and run the CLI again.
- Add `npx millwork-codegen --check` to CI.

## Use the output

Call `registerContract()` once, before the first read:

```ts
import { useRecommendedStore } from '@warp-drive/core'
import { JSONAPICache } from '@warp-drive/json-api'
import { contractRequests, registerContract } from 'my-app/generated'

const Store = useRecommendedStore({
  cache: JSONAPICache,
  ...registerContract(), // schemas and transformations
  handlers: [contractRequests], // REST and GraphQL only
})
```

- `enums.ts` has a Real Enums class for each enum. Use these classes, not string literals.
- `validators.ts` has a Standard Schema validator for each type. Give it to a Formwright form.
- `mocks.ts` has Harnessed factories, mock state and API harnesses. Use them in tests, with
  `@harnessed-ts/should` matchers.

## Classification

An object becomes an entity, a shape or a value, in this order:

1. A mark: `x-millwork: entity | shape | value`, `@millwork(kind: ...)` in GraphQL, or `classify`.
2. Entity: a JSON:API resource, a GraphQL type with `id: ID!`, or an object with `id` that a
   response gives at the top level.
3. Value: each property is `readOnly`.
4. Shape: every other object.

Run `npx millwork-codegen explain` when a type gets the wrong kind.
