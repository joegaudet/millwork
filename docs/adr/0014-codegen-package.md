# 0014: Codegen is a separate package with one intermediate form

## Status

Accepted (codegen C0).

## Context

The user wants one API contract (OpenAPI, JSON:API or GraphQL) to give the WarpDrive schemas,
the Millwork shapes and values, the Real Enums, the Formwright validators and the Harnessed
mocks. Core must stay free of peers, Ember and WarpDrive.

## Decision

- A new package `@millwork-ts/codegen` holds the CLI `millwork-codegen`, the readers, the
  intermediate form (the contract IR), the classifier and the emitters. It runs in Node only.
- The generator does not import a target library. It writes source text that imports them.
- Each reader writes the same IR. Each emitter reads only the IR. A new reader or emitter does
  not change the others.
- A new package `@millwork-ts/contract` holds the small run-time helpers that generated code
  needs: the Real Enums codec bridge and the normalizer that turns a REST or GraphQL response
  into a JSON:API document. It has no peers except core.
- The default WarpDrive door is SchemaRecord (Polaris). `door: 'legacy'` gives legacy-mode
  schemas with `withDefaults`. Only one door is on in one run.
- The generated files start with a "do not edit" line. `--check` fails when they differ from
  the contract.

## Consequences

- An app adds two dev and run-time packages. It does not add a peer to core.
- An emitter can only use what the IR records. Data that the IR drops is not in the output.
