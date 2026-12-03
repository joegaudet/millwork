# 0018: Codegen writes standard or legacy decorators

## Status

Accepted (codegen C5).

## Context

Ember apps compile decorators with legacy semantics (`decorator-transforms`). There, a Millwork
field is `@field declare city: string`, and `@field accessor city!: string` does not work.
Real Enums has the same two forms. The Harnessed `ApiHarness` route decorators (`@Get`) are
standard decorators only.

## Decision

- The config takes `decorators: 'standard' | 'legacy'`. The default is `'standard'`.
- `'legacy'` writes `declare` fields for shapes, values and enum `@is()` accessors.
- `'legacy'` writes the mocks as decorator-free `http.get(path, responder)` handlers. The
  export name stays `harnesses`, because `api.use(...harnesses)` takes both forms.
- The codegen guide tells Ember apps to set `'legacy'`.

## Consequences

- With `'legacy'`, the mocks have no per-route overrides by method name. Use
  `api.get(path).reply(...)` in a test for one route.

## Evidence

- `packages/codegen/tests/decorators.test.ts`, `packages/codegen/tests/legacy-mocks.test.ts`
- `examples/ember-app` (`decorators: 'legacy'`, three Formwright tests in Chrome)
