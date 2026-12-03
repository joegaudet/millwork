---
'@millwork-ts/core': minor
'@millwork-ts/codegen': minor
'@millwork-ts/contract': minor
---

Add codegen. `@millwork-ts/codegen` (the `millwork-codegen` CLI) reads one OpenAPI, JSON:API or
GraphQL contract and writes the WarpDrive schemas, the Millwork shapes and values, the
real-enums classes, the Formwright validators and the harnessed mocks. `@millwork-ts/contract`
has the run-time helpers that the generated code uses.

Core: a field takes `rules` (`minLength`, `pattern`, `minimum`, `maxItems` and the other JSON
Schema keywords). `shapeSchema` checks them. Hydrate does not (ADR 0016).
