# @millwork-ts/cli

Copy the source of the [Millwork](https://ember-workbench.dev/millwork/) codec packages into your
app, and update it: the `add` command of shadcn/ui, for Millwork.

```bash
npx @millwork-ts/cli add luxon
```

This command writes the source of `@millwork-ts/luxon` into `app/millwork/luxon/`. Then it
installs the npm packages that the copy imports: `@millwork-ts/core` and `luxon`. You own the
copy. Change it as necessary, for example to read a different wire form.

The package installs the `millwork` command. In an app that has `@millwork-ts/cli` in its
`devDependencies`, `pnpm millwork add luxon` does the same.

## What you can copy

`npx @millwork-ts/cli list` shows the names. Each name is a codec package, or one entry of a
codec package:

| Name                            | The source of                                  |
| ------------------------------- | ---------------------------------------------- |
| `color`                         | `@millwork-ts/color`                           |
| `cron`                          | `@millwork-ts/cron`                            |
| `date-fns`, `date-fns-tz`       | `@millwork-ts/date-fns`, and its `/tz`         |
| `dayjs`                         | `@millwork-ts/dayjs`                           |
| `decimal`                       | `@millwork-ts/decimal`                         |
| `dinero`                        | `@millwork-ts/dinero`                          |
| `geo`, `geo-wkt`, `geo-geohash` | `@millwork-ts/geo`, its `/wkt`, its `/geohash` |
| `ip`                            | `@millwork-ts/ip`                              |
| `luxon`                         | `@millwork-ts/luxon`                           |
| `phone`                         | `@millwork-ts/phone`                           |
| `quantity`                      | `@millwork-ts/quantity`                        |
| `rrule`                         | `@millwork-ts/rrule`                           |
| `semver`                        | `@millwork-ts/semver`                          |
| `temporal`                      | `@millwork-ts/temporal`                        |

A copy uses `@millwork-ts/core` from npm: `defineCodec`, the date parsers and the codec
registry. The CLI does not copy core or `@millwork-ts/warp-drive`. All codecs and shapes must use
the same core, and the CI of Millwork tests the WarpDrive adapter with each new WarpDrive.

## Use a copy

Import the codecs from your copy, not from the npm package. Register them before the store asks
for its Transformations:

```ts
import { codecs as luxon } from 'my-app/millwork/luxon/index.ts'
import { registerCodecs } from '@millwork-ts/warp-drive'

registerCodecs(luxon)
```

The copies are TypeScript (`.ts`). Your app needs TypeScript and
`@babel/plugin-transform-typescript`. If the peer library has no types of its own, install its
types too, for example `@types/luxon`. The `quantity` copy imports `js-quantities`, which has
no types, so the CLI also copies `js-quantities.d.ts`, the declaration of that module.

## Commands

```bash
millwork add [codecs...] [options]
millwork list
```

| Option          | Short | What it does                                                                       |
| --------------- | ----- | ---------------------------------------------------------------------------------- |
| `--yes`         | `-y`  | Do not ask. Files that you changed stay as they are.                               |
| `--overwrite`   | `-o`  | Overwrite the files that exist                                                     |
| `--cwd <cwd>`   | `-c`  | The folder of your app (default: the current folder)                               |
| `--all`         | `-a`  | Add all the codecs                                                                 |
| `--path <path>` | `-p`  | The folder of the copies (default: the path in `millwork.json`, or `app/millwork`) |
| `--silent`      | `-s`  | Show no output                                                                     |
| `--dry-run`     |       | Show the changes, and write nothing                                                |
| `--diff [path]` |       | Show the diffs: the first five changed files, or the named file. Writes nothing    |
| `--view [path]` |       | Show the files of this version: the first five, or the named file. Writes nothing  |

The first `add` writes `millwork.json`: the path of the copies, and a hash of each file that it
wrote. Later commands read it. Commit it with the copies. (`millwork.config.ts` is a different
file: the config of `millwork-codegen`.)

`millwork --version` shows the version. `--help` shows the usage.

## Update the copies

Run `add` again with the version that you want. A copy that you did not change gets the new
version. The CLI never overwrites a copy that you changed without a question:

```bash
npx @millwork-ts/cli@latest add luxon --dry-run          # the files that change
npx @millwork-ts/cli@latest add luxon --diff index.ts    # the change to one file
npx @millwork-ts/cli@latest add luxon --overwrite        # use the new version
```

The guide section [Copy the source](https://ember-workbench.dev/millwork/guide/#copy) has the
details.
