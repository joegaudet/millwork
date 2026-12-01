# Millwork

Millwork turns wire data into real objects for WarpDrive and ember-data. The plan is in
[docs/plan.md](docs/plan.md). The research is in [docs/research.md](docs/research.md). Design
decisions are in [docs/adr/](docs/adr/).

## The gate

Run all of these before you say that a change is done:

```bash
pnpm install
pnpm format:check
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

Adapter packages import the **built** output of `@millwork-ts/core` for `tsc` and for the
example app. Run `pnpm build` after a change to core, before you type-check them.

In vitest, each package except core aliases `@millwork-ts/core` to core's source with the
shared `coreSourceAlias` (`packages/core/tests/vitest-alias.ts`). The conformance helper imports
core's source, and one module copy keeps `onInvalid` the same for the helper and the codecs.

## Rules

- Write the test first. Run it and see it fail. Then write the code.
- Make every codec with `defineCodec` from `@millwork-ts/core`. Do not write the `Codec`
  object by hand, because `defineCodec` gives the null, error and freeze rules.
- `hydrate` never throws. `serialize` throws a `TypeError` on a value of the wrong type.
- A codec value is immutable. Use an immutable library type, or a frozen plain object.
- Core and every codec package import nothing from Ember or WarpDrive.
- The `@millwork-ts/warp-drive/legacy` entry imports nothing from WarpDrive at runtime.
- In `src/`, check types with `@sindresorhus/is`, not `typeof`. The lint rule enforces this.
- Use the terms `shape` (mutable, tracked) and `value` (immutable). Do not use "fragment".
- Write all prose in ASD-STE100 Simplified Technical English.
