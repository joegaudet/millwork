# 0016: Field rules in core

## Status

Accepted (codegen C0). Adds to ADR 0010.

## Context

`shapeSchema` checked required fields and codec reads only. An OpenAPI or GraphQL contract also
gives `minLength`, `pattern`, `minimum` and other constraints, and Formwright forms need them.
Two options were: rules in core, or a wrapper outside core.

## Decision

- A field takes `rules` (`FieldRules`) in the class form (`@field(ref, { rules })`) and in the
  JSON form (`{ name, rules }`). The names and the meaning are the JSON Schema keywords:
  `minLength`, `maxLength`, `pattern`, `minimum`, `maximum`, `exclusiveMinimum`,
  `exclusiveMaximum`, `multipleOf`, `minItems`, `maxItems`.
- Only `shapeSchema` reads the rules. Hydrate does not, so plan decision 14 stays true.
- A rule skips a raw value of another JSON type. A missing optional field skips all its rules.
- The issue message is `[millwork] <path>: <rule> <limit>`.
- The rules are frozen JSON in the definition.

## Consequences

- Hand-written shapes get the same checks as generated shapes.
- `rules` is a new key of the codec options object. A codec option named `rules` cannot exist.

## Evidence

- `packages/core/tests/shapes/rules.test.ts`
