# @millwork-ts/rrule

A Millwork codec for RFC 5545 recurrence rules with [rrule](https://github.com/jkbrzt/rrule).

## Install

```bash
pnpm add @millwork-ts/rrule @millwork-ts/core rrule
```

## Codecs

| Codec   | Value                    | Raw                                                    |
| ------- | ------------------------ | ------------------------------------------------------ |
| `rrule` | an `RRule` or `RRuleSet` | `"FREQ=WEEKLY;BYDAY=MO,WE"`, with or without `DTSTART` |

- The codec reads the string with `rrulestr`. A string with `EXDATE`, `RDATE` or more than one
  rule gives an `RRuleSet`.
- The codec writes `value.toString()`. A bare `"FREQ=…"` is written as `"RRULE:FREQ=…"`.
- A number part that is not a number, such as `COUNT=abc`, is bad input.
- **The value is not frozen.** rrule writes caches into the instance, and `RRuleSet` setters
  change it. Do not change the value. To change a rule, make a new one and set it.

## Time zones

rrule uses JavaScript `Date` values in UTC. It shows local times as "floating" UTC times. For
example, `DTSTART;TZID=America/New_York:20240101T090000` gives dates at `09:00Z`, not at
`14:00Z`. Read the dates with their UTC fields, or use the
[rrule time zone notes](https://github.com/jkbrzt/rrule#important-use-utc-dates). The codec
does not change this.

## Options

The codec has no options.

## Equality

`equals` compares the string form. `"FREQ=DAILY"` equals `"RRULE:FREQ=DAILY"`.

## Example with WarpDrive

> This example uses the planned API of `@millwork-ts/warp-drive` (plan section 4.3). That
> package is not complete yet.

```ts
import { valueField } from '@millwork-ts/warp-drive'

const MeetingSchema = {
  type: 'meeting',
  fields: [valueField('recurrence', 'rrule')],
}
```
