# 0004: The floor stays at WarpDrive 5.8.0

## Status

Accepted (M0, spike S1).

## Context

The research read only the 5.9.1 source. The plan sets the floor at 5.8 (decision 2). The CI
`floors` job pins `@warp-drive/core`, `@warp-drive/json-api` and `@warp-drive/legacy` to 5.8.0.
On 2026-12-01, 5.9.1 is the latest 5.9.x release.

## Decision

The peer range stays `@warp-drive/core` `^5.8.0`. No compat path for 5.8 is necessary.

## Consequences

The same spike suite gives the same result on both versions:

| Spike                                              | 5.8.0              | 5.9.1              |
| -------------------------------------------------- | ------------------ | ------------------ |
| S1 `schema-object`                                 | pass               | pass               |
| S1 polymorphic `schema-object`, discriminator key  | pass               | pass               |
| S1 polymorphic `schema-object`, `@hash`            | pass               | pass               |
| S1 `schema-array` with `options.key`               | pass               | pass               |
| S1 `kind: 'field'` Transformation                  | pass               | pass               |
| S1 `array:<name>` element transform                | pass               | pass               |
| S2 nested `setAttr` bugs                           | same bug           | same bug           |
| S2 polymorphic whole-object write bug              | same bug           | same bug           |
| S3 no memo on `kind: 'field'`                      | same               | same               |
| S4 `withDefaults`, model-fragments, legacy `Model` | pass               | pass               |
| S6 raw values                                      | same               | same               |
| Polaris `checkout` and `commit`                    | same               | same               |
| Total                                              | 37 pass, 4 `fails` | 37 pass, 4 `fails` |

- The legacy spikes need `ember-source` in the dev dependencies. It stays on 6.x:
  `@warp-drive/legacy` 5.8.0 imports the `ember` module, and ember-source 7 removed it.
- The spikes run with `DEBUG` off, and with all WarpDrive `features` and `deprecations` off
  (see `packages/warp-drive/tests/embroider-macros.ts`). A dev assert or a flag that is
  different between the versions does not show here. A throw in a spike is a runtime throw.
- The signal hooks are no-ops. No spike shows that a template renders again after a write.

## Evidence

- All files in `packages/warp-drive/tests/spikes/`.
- Local run on 5.8.0: a copy of the repo with the CI `floors` overrides, then
  `pnpm install --no-frozen-lockfile` and `vitest run tests/spikes`.
