# @millwork-ts/semver

A Millwork codec for semantic versions with [semver](https://github.com/npm/node-semver).

## Install

```bash
pnpm add @millwork-ts/semver @millwork-ts/core semver
```

## Codecs

| Codec    | Value             | Raw              |
| -------- | ----------------- | ---------------- |
| `semver` | a frozen `SemVer` | `"1.2.3-beta.1"` |

- Each hydrate makes a new `SemVer` instance, and the codec freezes it.
- `value.inc()` and `value.format()` change the instance, so they throw a `TypeError` on the
  frozen value. To get the next version, use `semver.inc(value.version, 'patch')` from the
  `semver` package. It gives a string.
- The codec writes the version with its build metadata, such as `"1.2.3+sha.5114f85"`.
- A leading `v` is removed: `"v1.2.3"` is written as `"1.2.3"`.

## Options

| Option  | Type      | Use                                                                          |
| ------- | --------- | ---------------------------------------------------------------------------- |
| `loose` | `boolean` | Read loose forms, such as `"=1.2.3"` and `"01.2.3"`. The default is `false`. |

## Equality

`equals` uses `semver.eq`. It ignores build metadata, as SemVer 2.0.0 tells. `"1.2.3+a"`
equals `"1.2.3+b"`. To sort versions, use `semver.compare`.

## Example with WarpDrive

> This example uses the planned API of `@millwork-ts/warp-drive` (plan section 4.3). That
> package is not complete yet.

```ts
import { valueField } from '@millwork-ts/warp-drive'

const ReleaseSchema = {
  type: 'release',
  fields: [valueField('version', 'semver')],
}
```
