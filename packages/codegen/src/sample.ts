// Sample strings for factories: a value that a simple pattern or length rule accepts.
import type { Rules } from './ir.js'

const CLASSES: Readonly<Record<string, string>> = { d: '0', w: 'a', s: ' ' }

/** The first character of a class body such as `a-z0-9-`. */
function firstOfClass(body: string): string | undefined {
  if (body.startsWith('^')) return undefined
  if (body.startsWith('\\')) return CLASSES[body[1]!]
  return body[0]
}

/**
 * The shortest string that a simple pattern accepts: literal characters, `\d`, `\w`, character
 * classes and the quantifiers `?`, `*`, `+`, `{n}` and `{n,m}`. It gives `undefined` for groups,
 * alternation and other forms.
 */
function fromPattern(pattern: string): string | undefined {
  let source = pattern
  if (source.startsWith('^')) source = source.slice(1)
  if (source.endsWith('$')) source = source.slice(0, -1)
  let out = ''
  let i = 0
  while (i < source.length) {
    let unit: string | undefined
    const char = source[i]!
    if (char === '[') {
      const end = source.indexOf(']', i + 1)
      if (end === -1) return undefined
      unit = firstOfClass(source.slice(i + 1, end))
      i = end + 1
    } else if (char === '\\') {
      const next = source[i + 1]!
      unit = CLASSES[next] ?? (/[A-Za-z0-9]/.test(next) ? undefined : next)
      i += 2
    } else if ('()|.'.includes(char)) {
      return undefined
    } else {
      unit = char
      i += 1
    }
    if (unit === undefined) return undefined
    let count = 1
    const quantifier = source[i]
    if (quantifier === '?' || quantifier === '*') {
      count = 0
      i += 1
    } else if (quantifier === '+') {
      i += 1
    } else if (quantifier === '{') {
      const end = source.indexOf('}', i)
      const min = Number(source.slice(i + 1, end).split(',')[0])
      if (end === -1 || Number.isNaN(min)) return undefined
      count = min
      i = end + 1
    }
    out += unit.repeat(count)
  }
  return out
}

/** A sample string for a field: from its pattern, else its name fitted to the length rules. */
export function sampleString(name: string, rules: Rules): string | undefined {
  if (rules.pattern !== undefined) return fromPattern(rules.pattern)
  let out = name
  if (rules.minLength !== undefined && out.length < rules.minLength) {
    out = out.padEnd(rules.minLength, 'x')
  }
  if (rules.maxLength !== undefined) out = out.slice(0, rules.maxLength)
  return out
}
