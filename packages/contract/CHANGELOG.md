# @millwork-ts/contract

## 1.1.0

### Minor Changes

- 7b66d71: Add codegen. `@millwork-ts/codegen` (the `millwork-codegen` CLI) reads one OpenAPI, JSON:API or
  GraphQL contract and writes the WarpDrive schemas, the Millwork shapes and values, the
  real-enums classes, the Formwright validators and the harnessed mocks. `@millwork-ts/contract`
  has the run-time helpers that the generated code uses.

  Core: a field takes `rules` (`minLength`, `pattern`, `minimum`, `maxItems` and the other JSON
  Schema keywords). `shapeSchema` checks them. Hydrate does not (ADR 0016).

### Patch Changes

- Updated dependencies [7b66d71]
  - @millwork-ts/core@1.1.0
