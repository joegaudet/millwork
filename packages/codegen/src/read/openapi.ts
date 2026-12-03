// The OpenAPI 3.0 and 3.1 reader. It writes the contract IR (ADR 0014).
import is from '@sindresorhus/is'
import { parse } from 'yaml'

import { codecForFormat, moneyPattern } from '../codecs.js'
import {
  ContractError,
  type Contract,
  type EnumType,
  type Field,
  type NamedType,
  type ObjectKind,
  type ObjectType,
  type Operation,
  type Rules,
  type ScalarType,
  type Source,
  type TypeRef,
  type UnionType,
} from '../ir.js'
import { pascal, singular } from '../names.js'

/** A JSON Schema object, as the reader sees it. */
export type Schema = Record<string, unknown>

const SCHEMA_PREFIX = '#/components/schemas/'
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const
const RULE_KEYS: ReadonlyArray<keyof Rules> = [
  'minLength',
  'maxLength',
  'pattern',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minItems',
  'maxItems',
]
const MARKS: ReadonlySet<string> = new Set(['entity', 'shape', 'value'])

/** Parses YAML or JSON text. */
export function parseDocument(text: string, file: string): Schema {
  const document: unknown = parse(text)
  if (!is.plainObject(document))
    throw new ContractError('the contract is not an object', { file, pointer: '' })
  return document as Schema
}

/** The state of one read. */
export class OpenApiReader {
  readonly types = new Map<string, NamedType>()
  readonly operations: Operation[] = []
  private readonly components: Schema

  constructor(
    readonly document: Schema,
    readonly file: string,
  ) {
    const components = (document['components'] as Schema | undefined)?.['schemas']
    this.components = is.plainObject(components) ? (components as Schema) : {}
  }

  source(pointer: string): Source {
    return { file: this.file, pointer }
  }

  /** Follows a local `$ref` that is not a named schema. */
  resolve(ref: string, at: string): Schema {
    if (!ref.startsWith('#/')) {
      throw new ContractError(`only local $ref values are supported: ${ref}`, this.source(at))
    }
    let node: unknown = this.document
    for (const part of ref.slice(2).split('/')) {
      node = (node as Schema | undefined)?.[part.replaceAll('~1', '/').replaceAll('~0', '~')]
    }
    if (!is.plainObject(node)) throw new ContractError(`$ref not found: ${ref}`, this.source(at))
    return node as Schema
  }

  /** The named schema of a `$ref`, or `undefined`. */
  named(schema: Schema): string | undefined {
    const ref = schema['$ref']
    return is.string(ref) && ref.startsWith(SCHEMA_PREFIX)
      ? ref.slice(SCHEMA_PREFIX.length)
      : undefined
  }

  readAll(): void {
    for (const [name, schema] of Object.entries(this.components)) {
      this.readNamed(name, schema as Schema)
    }
    this.readOperations()
  }

  /** Reads one named schema. A scalar alias or the money pattern gives no named type. */
  readNamed(name: string, schema: Schema): void {
    const pointer = `${SCHEMA_PREFIX.slice(1)}${name}`
    const typeName = pascal(name)
    if (this.types.has(typeName)) return
    if (this.isEnum(schema)) {
      this.addEnum(typeName, schema, pointer)
    } else if (this.isUnion(schema)) {
      this.addUnion(typeName, schema, pointer)
    } else if (this.isObject(schema) && !this.codecOf(schema)) {
      this.addObject(typeName, schema, pointer)
    }
  }

  isEnum(schema: Schema): boolean {
    return is.array(schema['enum']) && (schema['type'] === 'string' || is.undefined(schema['type']))
  }

  isUnion(schema: Schema): boolean {
    return is.array(schema['oneOf'] ?? schema['anyOf']) && is.plainObject(schema['discriminator'])
  }

  isObject(schema: Schema): boolean {
    return (
      is.plainObject(schema['properties']) ||
      is.array(schema['allOf']) ||
      schema['type'] === 'object'
    )
  }

  /** An explicit codec (`x-millwork: codec:<name>`), or the money pattern. */
  codecOf(schema: Schema): ScalarType | undefined {
    const mark = schema['x-millwork']
    if (is.string(mark) && mark.startsWith('codec:')) {
      return { kind: 'scalar', json: 'unknown', codec: { name: mark.slice('codec:'.length) } }
    }
    const properties = schema['properties']
    if (!is.plainObject(properties)) return undefined
    const codec = moneyPattern(properties as Record<string, { type?: unknown }>)
    return codec ? { kind: 'scalar', json: 'unknown', codec } : undefined
  }

  addEnum(name: string, schema: Schema, pointer: string): EnumType {
    const values = (schema['enum'] as unknown[]).filter(is.string)
    const names = schema['x-enum-varnames']
    const type: EnumType = {
      kind: 'enum',
      name,
      members: values.map((value, i) => ({
        name: is.array(names) && is.string(names[i]) ? pascal(names[i]) : pascal(value),
        value,
      })),
      source: this.source(pointer),
      ...(is.string(schema['description']) ? { description: schema['description'] } : {}),
    }
    this.types.set(name, type)
    return type
  }

  addUnion(name: string, schema: Schema, pointer: string): UnionType {
    const discriminator = schema['discriminator'] as Schema
    const property = discriminator['propertyName']
    if (!is.string(property)) {
      throw new ContractError('a discriminator needs a propertyName', this.source(pointer))
    }
    const members: Record<string, string> = {}
    const mapping = discriminator['mapping']
    if (is.plainObject(mapping)) {
      for (const [value, ref] of Object.entries(mapping as Record<string, string>)) {
        members[value] = pascal(ref.slice(ref.lastIndexOf('/') + 1))
      }
    } else {
      for (const option of (schema['oneOf'] ?? schema['anyOf']) as Schema[]) {
        const target = this.named(option)
        if (!target) throw new ContractError('a union member must be a $ref', this.source(pointer))
        const constant = this.constantOf(this.components[target] as Schema, property)
        members[constant ?? target] = pascal(target)
      }
    }
    const type: UnionType = {
      kind: 'union',
      name,
      discriminator: property,
      members,
      source: this.source(pointer),
    }
    this.types.set(name, type)
    return type
  }

  constantOf(schema: Schema | undefined, property: string): string | undefined {
    const prop = (schema?.['properties'] as Schema | undefined)?.[property] as Schema | undefined
    if (is.string(prop?.['const'])) return prop['const']
    const values = prop?.['enum']
    return is.array(values) && values.length === 1 && is.string(values[0]) ? values[0] : undefined
  }

  /** Merges `allOf` members into one object schema. */
  flatten(schema: Schema, pointer: string): Schema {
    const parts = schema['allOf']
    if (!is.array(parts)) return schema
    const properties: Schema = {}
    const required = new Set<string>()
    for (const part of [...(parts as Schema[]), { ...schema, allOf: undefined }]) {
      const ref = part['$ref']
      const resolved = is.string(ref) ? this.resolve(ref, pointer) : part
      const flat = this.flatten(resolved, pointer)
      Object.assign(properties, flat['properties'] ?? {})
      for (const name of (flat['required'] as string[] | undefined) ?? []) required.add(name)
    }
    return { ...schema, allOf: undefined, type: 'object', properties, required: [...required] }
  }

  addObject(name: string, schema: Schema, pointer: string, input = false): ObjectType {
    const flat = this.flatten(schema, pointer)
    const required = new Set((flat['required'] as string[] | undefined) ?? [])
    const mark = flat['x-millwork']
    const type: ObjectType = {
      kind: 'object',
      name,
      fields: [],
      source: this.source(pointer),
      hints: {
        ...(is.string(mark) && MARKS.has(mark) ? { mark: mark as ObjectKind } : {}),
        ...(input ? { input } : {}),
      },
      ...(is.string(flat['description']) ? { description: flat['description'] } : {}),
    }
    this.types.set(name, type)
    const properties = (flat['properties'] as Record<string, Schema> | undefined) ?? {}
    for (const [prop, propSchema] of Object.entries(properties)) {
      type.fields.push(
        this.field(name, prop, propSchema, required.has(prop), `${pointer}/properties/${prop}`),
      )
    }
    return type
  }

  field(parent: string, name: string, schema: Schema, required: boolean, pointer: string): Field {
    const ref = schema['$ref']
    const target = is.string(ref) && !this.named(schema) ? this.resolve(ref, pointer) : schema
    const rules: Rules = {}
    for (const rule of RULE_KEYS) {
      if (!is.undefined(target[rule])) (rules as Record<string, unknown>)[rule] = target[rule]
    }
    const type = target['type']
    const constant = is.string(target['const']) ? target['const'] : undefined
    return {
      name,
      type: this.typeOf(target, parent, name, pointer),
      optional: !required,
      nullable: target['nullable'] === true || (is.array(type) && type.includes('null')),
      readOnly: target['readOnly'] === true,
      ...(Object.keys(rules).length > 0 ? { rules } : {}),
      ...(is.string(target['description']) ? { description: target['description'] } : {}),
      ...(is.undefined(target['example']) ? {} : { example: target['example'] }),
      ...(is.undefined(target['default']) ? {} : { default: target['default'] }),
      ...(constant ? { constant } : {}),
    }
  }

  /** The IR type of a schema. Inline enums, unions and objects get a name from the parent. */
  typeOf(schema: Schema, parent: string, prop: string, pointer: string): TypeRef {
    const named = this.named(schema)
    if (named) return this.refTo(named, pointer)
    if (is.string(schema['$ref'])) {
      return this.typeOf(this.resolve(schema['$ref'], pointer), parent, prop, pointer)
    }
    const codec = this.codecOf(schema)
    if (codec) return codec
    const inlineName = is.string(schema['x-millwork-name'])
      ? pascal(schema['x-millwork-name'])
      : is.string(schema['title'])
        ? pascal(schema['title'])
        : `${parent}${pascal(prop)}`
    if (this.isEnum(schema))
      return { kind: 'ref', name: this.addEnum(inlineName, schema, pointer).name }
    if (this.isUnion(schema))
      return { kind: 'ref', name: this.addUnion(inlineName, schema, pointer).name }
    const options = schema['oneOf'] ?? schema['anyOf']
    if (is.array(options)) {
      const real = (options as Schema[]).filter(option => option['type'] !== 'null')
      if (real.length === 1) return this.typeOf(real[0]!, parent, prop, pointer)
      throw new ContractError(
        `${parent}.${prop}: a oneOf or anyOf needs a discriminator; or mark it "x-millwork: codec:<name>"`,
        this.source(pointer),
      )
    }
    if (is.array(schema['allOf'])) {
      const parts = schema['allOf'] as Schema[]
      if (parts.length === 1 && this.named(parts[0]!))
        return this.refTo(this.named(parts[0]!)!, pointer)
    }
    const types = is.array(schema['type']) ? (schema['type'] as string[]) : [schema['type']]
    const type = types.find(t => t !== 'null')
    if (type === 'array') {
      const items = (schema['items'] as Schema | undefined) ?? {}
      return { kind: 'array', of: this.typeOf(items, parent, singular(prop), `${pointer}/items`) }
    }
    if (this.isObject(schema)) {
      if (!is.plainObject(schema['properties']) && !is.array(schema['allOf'])) {
        return { kind: 'scalar', json: 'unknown' }
      }
      return { kind: 'ref', name: this.addObject(inlineName, schema, pointer).name }
    }
    if (type === 'string' || type === 'integer' || type === 'number' || type === 'boolean') {
      const codec = codecForFormat(type, is.string(schema['format']) ? schema['format'] : undefined)
      return codec ? { kind: 'scalar', json: type, codec } : { kind: 'scalar', json: type }
    }
    return { kind: 'scalar', json: 'unknown' }
  }

  /** A `$ref` to a named schema: a named type, or the scalar of an alias. */
  refTo(name: string, pointer: string): TypeRef {
    const schema = this.components[name] as Schema | undefined
    if (!schema)
      throw new ContractError(`$ref not found: ${SCHEMA_PREFIX}${name}`, this.source(pointer))
    const codec = this.codecOf(schema)
    if (codec) return codec
    this.readNamed(name, schema)
    const typeName = pascal(name)
    if (this.types.has(typeName)) return { kind: 'ref', name: typeName }
    return this.typeOf(schema, typeName, '', `${SCHEMA_PREFIX.slice(1)}${name}`)
  }

  /** The JSON schema of the first JSON media type in a `content` map. */
  jsonContent(content: unknown): Schema | undefined {
    if (!is.plainObject(content)) return undefined
    const entry = Object.entries(content as Record<string, Schema>).find(([type]) =>
      /json/.test(type),
    )
    const schema = entry?.[1]['schema']
    return is.plainObject(schema) ? (schema as Schema) : undefined
  }

  readOperations(): void {
    const paths = (this.document['paths'] as Record<string, Schema> | undefined) ?? {}
    for (const [path, item] of Object.entries(paths)) {
      for (const method of METHODS) {
        const op = item[method] as Schema | undefined
        if (!is.plainObject(op)) continue
        const pointer = `/paths/${path.replaceAll('~', '~0').replaceAll('/', '~1')}/${method}`
        const id = is.string(op['operationId']) ? op['operationId'] : `${method}${pascal(path)}`
        const tags = op['tags']
        const group = is.array(tags) && is.string(tags[0]) ? tags[0] : (path.split('/')[1] ?? 'api')
        const params = [...path.matchAll(/\{([^}]+)\}/g)].map(match => match[1]!)
        const body = this.jsonContent((op['requestBody'] as Schema | undefined)?.['content'])
        const responses = (op['responses'] as Record<string, Schema> | undefined) ?? {}
        const [status, response] = Object.entries(responses).find(([code]) =>
          /^2\d\d$/.test(code),
        ) ?? ['200', {}]
        const responseSchema = this.jsonContent(response['content'])
        this.operations.push({
          id,
          method: method.toUpperCase() as Operation['method'],
          path: path.replace(/\{([^}]+)\}/g, ':$1'),
          group,
          params,
          status: Number(status),
          ...(body
            ? { requestBody: this.typeOf(body, pascal(id), 'body', `${pointer}/requestBody`) }
            : {}),
          ...(responseSchema
            ? {
                response: this.typeOf(
                  responseSchema,
                  pascal(id),
                  'response',
                  `${pointer}/responses/${status}`,
                ),
              }
            : {}),
          source: this.source(pointer),
        })
      }
    }
  }
}

/** Reads an OpenAPI 3.0 or 3.1 document. The result is not classified yet. */
export function readOpenApi(text: string, file: string): Contract {
  const document = parseDocument(text, file)
  const version = document['openapi']
  if (!is.string(version) || !/^3\.[01]\./.test(version)) {
    throw new ContractError('only OpenAPI 3.0 and 3.1 are supported', { file, pointer: '/openapi' })
  }
  const reader = new OpenApiReader(document, file)
  reader.readAll()
  const info = document['info'] as Schema | undefined
  return {
    kind: 'openapi',
    title: is.string(info?.['title']) ? info['title'] : 'API',
    types: reader.types,
    operations: reader.operations,
    document,
    file,
  }
}
