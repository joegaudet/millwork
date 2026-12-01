# Contributing

## Layout

| Path                  | Contents                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `packages/core`       | `@millwork-ts/core`: the codec contract, shapes, values and the codecs that need no peer library |
| `packages/warp-drive` | `@millwork-ts/warp-drive`: Transformations, `@attr` transforms and nested fields for WarpDrive   |
| `docs/plan.md`        | The plan and the milestones                                                                      |
| `docs/adr/`           | Architecture decision records                                                                    |

## The gate

See [CLAUDE.md](CLAUDE.md), section "The gate". CI runs the same commands on Node 22 and 24, and
runs the unit tests again with the lowest supported WarpDrive (5.8.0).

## Releases

Add a changeset (`pnpm changeset`) to each PR that changes a published package. The release
flow is the same as in real-enums: `release.yml` opens the version PR, and a `v*` tag
publishes.
