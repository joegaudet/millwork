import { defineCodec } from '@millwork-ts/core'
import semverLib, { type SemVer as SemVerType } from 'semver'

/** The `SemVer` class of the `semver` package. */
export const SemVer = semverLib.SemVer
/** A `SemVer` instance. The codec freezes it. */
export type SemVer = SemVerType

/** Options of the `semver` codec. */
export interface SemverOptions {
  /** Read loose forms such as `=1.2.3` and `01.2.3`. The default is `false`. */
  loose?: boolean
}

/**
 * The `semver` codec: `"1.2.3-beta.1"` to a frozen `SemVer`. Each hydrate makes a new
 * instance. `inc()` and `format()` write to the instance, so they throw on the frozen value.
 * Use `semver.inc(value.version, 'patch')`, which gives a string. Serialize keeps build
 * metadata. `equals` uses `semver.eq`, so it ignores build metadata (SemVer 2.0.0, section 10).
 */
export const semver = defineCodec<string, SemVer, SemverOptions | undefined>({
  name: 'semver',
  isValue: (input): input is SemVer => input instanceof SemVer,
  equals: (a, b) => semverLib.eq(a, b),
  parse: (raw, options) => Object.freeze(new SemVer(raw, { loose: options?.loose === true })),
  format: value =>
    value.build.length > 0 ? `${value.version}+${value.build.join('.')}` : value.version,
})

/** The codecs of this package, keyed by name. */
export const codecs = Object.freeze({ semver })
