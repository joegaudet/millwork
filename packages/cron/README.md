# @millwork-ts/cron

A Millwork codec for cron expressions with [croner](https://github.com/Hexagon/croner).

## Install

```bash
pnpm add @millwork-ts/cron @millwork-ts/core croner
```

## Codecs

| Codec  | Value                                              | Raw             |
| ------ | -------------------------------------------------- | --------------- |
| `cron` | a frozen `{ expression, dialect, next, nextRuns }` | `"0 9 * * 1-5"` |

- croner checks the expression. A bad field, such as `61` minutes, is bad input.
- The codec writes the expression with one space between the fields.
- `value.next(from?)` gives the first run after `from`, or `null`. The default of `from` is
  now.
- `value.nextRuns(count, from?)` gives the next `count` runs.
- The run times use the local time zone of the device.
- The codec does not start a job. To run a job, use croner directly.

## Options

| Option    | Type                    | Use                                                                                      |
| --------- | ----------------------- | ---------------------------------------------------------------------------------------- |
| `dialect` | `'unix'` \| `'seconds'` | `'unix'` has 5 fields. `'seconds'` has 6 fields, seconds first. The default is `'unix'`. |

## Equality

`equals` compares the expression, with one space between the fields, and the dialect.
`"0  9 * * 1-5"` equals `"0 9 * * 1-5"`. `"0 9 * * MON-FRI"` does not equal `"0 9 * * 1-5"`.

## Example with WarpDrive

> This example uses the planned API of `@millwork-ts/warp-drive` (plan section 4.3). That
> package is not complete yet.

```ts
import { valueField } from '@millwork-ts/warp-drive'

const ReportSchema = {
  type: 'report',
  fields: [valueField('schedule', 'cron', { dialect: 'seconds' })],
}
```
