// The JSON Schema reader (2020-12 and draft-07). It writes the contract IR (ADR 0014) with the
// shared schema walker. A JSON Schema has no operations.
import is from '@sindresorhus/is'

import { ContractError, type Contract } from '../ir.js'
import { pascal } from '../names.js'
import { localResolver, parseDocument, SchemaWalker, type Schema } from './schema.js'

/** A JSON Schema dialect that the reader accepts. */
export type Dialect = '2020-12' | 'draft-07'

const DIALECTS: ReadonlyArray<readonly [Dialect, RegExp]> = [
  ['2020-12', /^https?:\/\/json-schema\.org\/draft\/2020-12\/schema#?$/],
  ['draft-07', /^https?:\/\/json-schema\.org\/draft-07\/schema#?$/],
]

/** The definitions prefix of each dialect. */
const PREFIX: Readonly<Record<Dialect, string>> = {
  '2020-12': '#/$defs/',
  'draft-07': '#/definitions/',
}

/** The dialect of a document. With no `$schema`, it is 2020-12. */
export function dialectOf(document: Schema, file: string): Dialect {
  const uri = document['$schema']
  if (is.undefined(uri)) return '2020-12'
  const match = DIALECTS.find(([, pattern]) => is.string(uri) && pattern.test(uri))
  if (!match) {
    throw new ContractError('only JSON Schema 2020-12 and draft-07 are supported', {
      file,
      pointer: '/$schema',
    })
  }
  return match[0]
}

/** The name of the root schema: `x-millwork-name`, then `title`, then the file name. */
export function rootName(document: Schema, file: string): string {
  const name = document['x-millwork-name'] ?? document['title']
  const stem = file.slice(file.lastIndexOf('/') + 1).split('.')[0] ?? file
  return pascal(is.string(name) ? name : stem)
}

/** `true` when the root schema gives a named type: an object, an enum or a union. */
function hasRootType(document: Schema): boolean {
  return (
    is.plainObject(document['properties']) ||
    is.array(document['allOf']) ||
    is.array(document['enum']) ||
    is.array(document['oneOf']) ||
    is.array(document['anyOf'])
  )
}

/** Reads a JSON Schema document. The result is not classified yet. */
export function readJsonSchema(text: string, file: string): Contract {
  const document = parseDocument(text, file)
  const dialect = dialectOf(document, file)
  const prefix = PREFIX[dialect]
  const walker = new SchemaWalker(localResolver(document, file, prefix), {
    refSiblings: dialect !== 'draft-07',
    inferDiscriminator: true,
  })
  walker.readDefinitions()
  const name = rootName(document, file)
  if (hasRootType(document)) {
    const at = { file, pointer: '' }
    if (walker.types.has(name)) {
      throw new ContractError(
        `the root schema and ${prefix}${name} have the same name ${name}; give the root schema an "x-millwork-name"`,
        at,
      )
    }
    walker.readNamed(name, document, at)
    if (!walker.types.has(name) && (is.array(document['oneOf']) || is.array(document['anyOf']))) {
      throw new ContractError(
        `${name}: a oneOf or anyOf needs a discriminator; or mark it "x-millwork: codec:<name>"`,
        at,
      )
    }
  }
  return {
    kind: 'json-schema',
    title: is.string(document['title']) ? document['title'] : name,
    types: walker.types,
    operations: [],
    document,
    file,
  }
}
