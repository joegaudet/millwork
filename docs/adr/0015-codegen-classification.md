# 0015: How codegen classifies a contract type

## Status

Accepted (codegen C0).

## Context

A contract does not say if an object is an entity, a shape or a value. The generator must
decide, and the app must be able to see and change the decision.

## Decision

The classifier uses these rules in this order:

1. An explicit mark wins: `x-millwork: entity | shape | value` in OpenAPI, a
   `@millwork(kind: ...)` directive in GraphQL, or the `classify` map in the config.
2. Entity: a JSON:API resource object, a GraphQL object type with `id: ID!`, or an OpenAPI
   object with an `id` property that an operation gives at the top level of a response (also
   inside an array or a `data` property).
3. Value: every property is `readOnly`.
4. Shape: every other object.

- An inline object gets the name of its parent plus the property name, in PascalCase. A
  `title` or `x-millwork-name` replaces it.
- Two types with the same structure and different names stay two types.
- `millwork-codegen explain` prints the rule and the source of each decision.

## Consequences

- The default is a shape, because a form can edit a shape. A wrong default costs little.
- An app with an unusual API uses marks or the config, not changes to the generated files.
