import { describe, expect, test } from 'vitest'

import { ContractError, type ObjectType } from '../src/ir.js'
import { readOpenApi } from '../src/read/openapi.js'
import { localResolver, SchemaWalker, type Schema } from '../src/read/schema.js'

const document: Schema = {
  $defs: {
    Address: {
      type: 'object',
      required: ['street'],
      properties: { street: { type: 'string', minLength: 1 }, zip: { type: 'string' } },
    },
    Customer: {
      type: 'object',
      properties: { name: { type: 'string' }, home: { $ref: '#/$defs/Address' } },
    },
  },
}

function walk(doc: Schema, prefix: string): SchemaWalker {
  const walker = new SchemaWalker(localResolver(doc, 'customer.schema.json', prefix))
  walker.readDefinitions()
  return walker
}

describe('the schema walker', () => {
  test('reads the named schemas at the definitions prefix that it gets', () => {
    const walker = walk(document, '#/$defs/')
    expect([...walker.types.keys()]).toEqual(['Address', 'Customer'])
    const customer = walker.types.get('Customer') as ObjectType
    expect(customer.source).toEqual({ file: 'customer.schema.json', pointer: '/$defs/Customer' })
    expect(customer.fields.find(f => f.name === 'home')?.type).toEqual({
      kind: 'ref',
      name: 'Address',
    })
  })

  test('reads the rules and the required list of each field', () => {
    const address = walk(document, '#/$defs/').types.get('Address') as ObjectType
    expect(address.fields[0]).toMatchObject({
      name: 'street',
      optional: false,
      rules: { minLength: 1 },
    })
  })

  test('stops on a $ref to a named schema that is not there', () => {
    const broken: Schema = {
      definitions: { A: { type: 'object', properties: { b: { $ref: '#/definitions/B' } } } },
    }
    expect(() => walk(broken, '#/definitions/')).toThrow(
      new ContractError('$ref not found: #/definitions/B', {
        file: 'customer.schema.json',
        pointer: '/definitions/A/properties/b',
      }),
    )
  })
})

describe('the local resolver', () => {
  const draft07: Schema = {
    definitions: {
      State: { type: 'string', enum: ['open', 'paid'] },
      'a/b': { type: 'object', properties: { id: { type: 'string' } } },
      Order: {
        type: 'object',
        properties: {
          state: { $ref: '#/definitions/State' },
          note: { $ref: '#/definitions/a~1b/properties/id' },
        },
      },
    },
  }

  test('reads the draft-07 definitions prefix', () => {
    const walker = walk(draft07, '#/definitions/')
    expect(walker.types.get('State')).toMatchObject({
      kind: 'enum',
      source: { file: 'customer.schema.json', pointer: '/definitions/State' },
    })
    const order = walker.types.get('Order') as ObjectType
    expect(order.fields.map(f => f.type)).toEqual([
      { kind: 'ref', name: 'State' },
      { kind: 'scalar', json: 'string' },
    ])
  })

  test('follows a local $ref with escaped pointer parts to a schema that is not named', () => {
    const resolver = localResolver(draft07, 'customer.schema.json', '#/definitions/')
    const at = { file: 'customer.schema.json', pointer: '/x' }
    expect(resolver.resolve('#/definitions/a~1b/properties/id', at)).toEqual({
      schema: { type: 'string' },
      source: { file: 'customer.schema.json', pointer: '/definitions/a~1b/properties/id' },
    })
  })

  test('stops on a $ref that is not local, with the pointer of the $ref', () => {
    const remote: Schema = {
      $defs: { A: { type: 'object', properties: { b: { $ref: 'other.json#/$defs/B' } } } },
    }
    expect(() => walk(remote, '#/$defs/')).toThrow(
      new ContractError('only local $ref values are supported: other.json#/$defs/B', {
        file: 'customer.schema.json',
        pointer: '/$defs/A/properties/b',
      }),
    )
  })

  test('gives an empty list of definitions when the prefix is not in the document', () => {
    expect(walk({ title: 'Empty' }, '#/$defs/').types.size).toBe(0)
  })
})

describe('the OpenAPI reader on the walker', () => {
  test('keeps the pointers of OpenAPI schemas and operations', () => {
    const contract = readOpenApi(
      JSON.stringify({
        openapi: '3.1.0',
        info: { title: 'T' },
        paths: {
          '/a/{id}': {
            get: {
              operationId: 'getA',
              responses: {
                '200': {
                  content: {
                    'application/json': { schema: { $ref: '#/components/schemas/A' } },
                  },
                },
              },
            },
          },
        },
        components: { schemas: { A: { type: 'object', properties: { id: { type: 'string' } } } } },
      }),
      'api.json',
    )
    expect(contract.types.get('A')?.source).toEqual({
      file: 'api.json',
      pointer: '/components/schemas/A',
    })
    expect(contract.operations[0]).toMatchObject({
      response: { kind: 'ref', name: 'A' },
      source: { file: 'api.json', pointer: '/paths/~1a~1{id}/get' },
    })
  })
})
