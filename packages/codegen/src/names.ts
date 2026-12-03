// Names for generated code: classes, files, resource types and member names.

const WORD = /[A-Z]{2,}(?=[A-Z][a-z]|[^A-Za-z]|$)|[A-Z]?[a-z0-9]+|[A-Z]+|[0-9]+/g

/** The words of a name: `lineItem`, `line-item`, `LINE_ITEM` all give `['line', 'item']`. */
export function words(name: string): string[] {
  return (name.match(WORD) ?? []).map(word => word.toLowerCase())
}

/** `line-item` → `LineItem`. */
export function pascal(name: string): string {
  const out = words(name)
    .map(word => word[0]!.toUpperCase() + word.slice(1))
    .join('')
  return /^[0-9]/.test(out) ? `N${out}` : out || 'Unnamed'
}

/** `LineItem` → `lineItem`. */
export function camel(name: string): string {
  const out = pascal(name)
  return out[0]!.toLowerCase() + out.slice(1)
}

/** `LineItem` → `line-item`. The WarpDrive resource type and the file name. */
export function kebab(name: string): string {
  return words(name).join('-')
}

/** A simple English plural for state keys: `order` → `orders`, `address` → `addresses`. */
export function plural(name: string): string {
  if (/(s|x|z|ch|sh)$/.test(name)) return `${name}es`
  if (/[^aeiou]y$/.test(name)) return `${name.slice(0, -1)}ies`
  return `${name}s`
}

/** A simple English singular: `orders` → `order`, `addresses` → `address`. */
export function singular(name: string): string {
  if (/ies$/.test(name)) return `${name.slice(0, -3)}y`
  if (/(ss|x|z|ch|sh)es$/.test(name)) return name.slice(0, -2)
  if (/s$/.test(name) && !/ss$/.test(name)) return name.slice(0, -1)
  return name
}

const RESERVED = new Set([
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'import',
  'in',
  'instanceof',
  'new',
  'null',
  'return',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
  'let',
  'static',
  'implements',
  'interface',
  'package',
  'private',
  'protected',
  'public',
  'await',
])

/** A property key in source: bare when it is an identifier, quoted when not. */
export function key(name: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name)
}

/** A safe variable name. */
export function identifier(name: string): string {
  const out = camel(name)
  return RESERVED.has(out) ? `${out}_` : out
}
