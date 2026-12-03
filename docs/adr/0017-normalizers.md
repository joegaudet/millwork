# 0017: Codegen normalizers for REST and GraphQL wires

## Status

Accepted (codegen C0).

## Context

WarpDrive's cache reads JSON:API documents. A plain REST or GraphQL response is not one, so the
generated schemas alone do not load it.

## Decision

- For each contract that is not JSON:API, codegen writes a data map: for each entity, its
  resource type, its id field, its attributes and its relationships.
- `@millwork-ts/contract` has one walker, `toJsonApi(map, type, body)`. It walks a response
  body with the map, finds each entity by its id, and gives a JSON:API document with `data`
  and `included`. A nested entity becomes a relationship and an `included` member.
- Codegen writes a RequestManager handler, `contractHandler`, that calls the walker for each
  request that has `options.contract` with the response type.
- A JSON:API contract needs no normalizer.

## Consequences

- The generated part is data only. A fix to the walker fixes every app.
- A response that does not hold the entities in a known place needs a mark in the contract.
