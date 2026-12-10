import { describe, expect, test } from 'vitest'

import { ContractError, type ObjectType } from '../src/ir.js'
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
