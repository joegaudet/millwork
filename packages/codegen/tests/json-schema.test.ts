// The JSON Schema reader (PRD "JSON Schema input", WI-2). Each test is one acceptance criterion.
import { afterEach, describe, expect, test, vi } from 'vitest'

import type { Config } from '../src/config.js'
import { generate, readContract, sourceKind } from '../src/generate.js'
import { ContractError, type ObjectType, type UnionType } from '../src/ir.js'
import { fixture } from './helpers.js'

const SCHEMA_2020 = 'https://json-schema.org/draft/2020-12/schema'

/** A `read` option that gives each file from a map. */
function files(map: Record<string, unknown>): (path: string) => string {
  return path => {
    const value = map[path]
    if (value === undefined) throw new Error(`no file ${path}`)
    return typeof value === 'string' ? value : JSON.stringify(value)
  }
}

function read(path: string, document: unknown, config: Partial<Config> = {}) {
  return readContract({ source: { path }, ...config }, { read: files({ [path]: document }) })
}

/** The rejection of a promise, as a `ContractError`. */
async function failure(promise: Promise<unknown>): Promise<ContractError> {
  const error: unknown = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(ContractError)
  return error as ContractError
}

describe('FR-1: select the JSON Schema reader', () => {
  test('an explicit kind always wins', async () => {
    const contract = await read(
      'model.json',
      { properties: { a: { type: 'string' } } },
      { source: { kind: 'json-schema', path: 'model.json' } },
    )
    expect(contract.kind).toBe('json-schema')
  })

  test('a file with a $schema key and no kind goes to the JSON Schema reader, not GraphQL', async () => {
    const contract = await readContract(
      { source: { path: 'order.schema.json' } },
      { read: fixture },
    )
    expect(contract.kind).toBe('json-schema')
  })

  test('a .json file with an openapi key goes to the OpenAPI reader, as today', () => {
    const text = JSON.stringify({ openapi: '3.1.0', info: { title: 'T' }, paths: {} })
    expect(sourceKind({ source: { path: 'api.schema.json' } }, text)).toBe('openapi')
  })

  test('an introspection file with __schema or data.__schema goes to the GraphQL reader', () => {
    const config = { source: { path: 'schema.json' } }
    expect(sourceKind(config, JSON.stringify({ __schema: { types: [] } }))).toBe('graphql')
    expect(sourceKind(config, JSON.stringify({ data: { __schema: { types: [] } } }))).toBe(
      'graphql',
    )
  })

  test('a JSON Schema with no $schema key goes to the JSON Schema reader by its keys', () => {
    const config = { source: { path: 'order.schema.json' } }
    expect(sourceKind(config, JSON.stringify({ $defs: {} }))).toBe('json-schema')
    expect(sourceKind(config, JSON.stringify({ definitions: {} }))).toBe('json-schema')
    expect(sourceKind(config, JSON.stringify({ type: 'object', properties: {} }))).toBe(
      'json-schema',
    )
  })

  test('with no text, the kind comes from the file name, as today', () => {
    expect(sourceKind({ source: { path: 'schema.json' } })).toBe('graphql')
    expect(sourceKind({ source: { path: 'api.yaml' } })).toBe('openapi')
  })
})

describe('FR-2: read the definitions and the root schema', () => {
  test('a root object with no title gets the name of the file', async () => {
    const contract = await readContract(
      { source: { path: 'order.schema.json' } },
      { read: fixture },
    )
    const order = contract.types.get('Order') as ObjectType
    expect(order.kind).toBe('object')
    expect(order.source).toEqual({ file: 'order.schema.json', pointer: '' })
    expect([...contract.types.keys()]).toEqual(
      expect.arrayContaining(['Order', 'OrderState', 'Address', 'LineItem', 'Customer']),
    )
  })

  test('x-millwork-name comes before title, and title before the file name', async () => {
    const base = { $schema: SCHEMA_2020, properties: { a: { type: 'string' } } }
    const named = await read('a.schema.json', { ...base, title: 'b', 'x-millwork-name': 'c' })
    expect([...named.types.keys()]).toEqual(['C'])
    const titled = await read('a.schema.json', { ...base, title: 'line item' })
    expect([...titled.types.keys()]).toEqual(['LineItem'])
  })

  test('a root with only $defs gives one type for each entry, and no root type', async () => {
    const contract = await read('models.schema.json', {
      $schema: SCHEMA_2020,
      $defs: {
        A: { type: 'object', properties: { a: { type: 'string' } } },
        B: { type: 'string', enum: ['x', 'y'] },
      },
    })
    expect([...contract.types.keys()]).toEqual(['A', 'B'])
  })

  test('a root schema and a definition with the same name stop the run', async () => {
    const error = await failure(
      read('a.schema.json', {
        $schema: SCHEMA_2020,
        properties: { a: { type: 'string' } },
        $defs: { A: { type: 'object', properties: { b: { type: 'string' } } } },
      }),
    )
    expect(error.message).toContain('#/$defs/A have the same name A')
    expect(error.message).toContain('x-millwork-name')
  })

  test('a root oneOf with no discriminator stops the run with the error of today', async () => {
    const error = await failure(
      read('pay.schema.json', {
        $schema: SCHEMA_2020,
        oneOf: [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }],
        $defs: {
          A: { type: 'object', properties: { a: { type: 'string' } } },
          B: { type: 'object', properties: { b: { type: 'string' } } },
        },
      }),
    )
    expect(error.message).toContain('Pay: a oneOf or anyOf needs a discriminator')
  })

  test('a root oneOf with a const property becomes a named union', async () => {
    const contract = await read('pay.schema.json', {
      $schema: SCHEMA_2020,
      oneOf: [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }],
      $defs: {
        A: { type: 'object', required: ['k'], properties: { k: { const: 'a' } } },
        B: { type: 'object', required: ['k'], properties: { k: { const: 'b' } } },
      },
    })
    expect(contract.types.get('Pay')).toMatchObject({
      kind: 'union',
      discriminator: 'k',
      members: { a: 'A', b: 'B' },
      source: { file: 'pay.schema.json', pointer: '' },
    })
  })

  test('a root enum becomes a named enum', async () => {
    const contract = await read('order-state.schema.json', {
      $schema: SCHEMA_2020,
      enum: ['open', 'closed'],
    })
    expect(contract.types.get('OrderState')).toMatchObject({ kind: 'enum' })
  })
})

describe('FR-3: accept 2020-12 and draft-07 only', () => {
  test('another $schema stops the run with the pointer /$schema', async () => {
    const error = await failure(
      read('a.schema.json', {
        $schema: 'http://json-schema.org/draft-04/schema#',
        properties: { a: { type: 'string' } },
      }),
    )
    expect(error.message).toContain('only JSON Schema 2020-12 and draft-07 are supported')
    expect(error.source).toEqual({ file: 'a.schema.json', pointer: '/$schema' })
  })

  test('draft-07 ignores the keywords next to a $ref', async () => {
    const contract = await readContract(
      { source: { path: 'customer.draft07.schema.json' } },
      { read: fixture },
    )
    const customer = contract.types.get('Customer') as ObjectType
    const home = customer.fields.find(f => f.name === 'home')!
    expect(home.type).toEqual({ kind: 'ref', name: 'Address' })
    expect(home.readOnly).toBe(false)
    expect(home.description).toBeUndefined()
  })

  test('2020-12 reads the keywords next to a $ref', async () => {
    const contract = await readContract(
      { source: { path: 'order.schema.json' } },
      { read: fixture },
    )
    const shipTo = (contract.types.get('Order') as ObjectType).fields.find(f => f.name === 'shipTo')
    expect(shipTo?.description).toBe('The address for the parcel.')
  })

  test('with no $schema and an explicit kind, the reader uses 2020-12', async () => {
    const contract = await read(
      'a.json',
      { $defs: { A: { type: 'object', properties: { a: { type: 'string' } } } } },
      { source: { kind: 'json-schema', path: 'a.json' } },
    )
    expect([...contract.types.keys()]).toEqual(['A'])
  })
})

describe('FR-4: infer a union discriminator', () => {
  test('a oneOf of named schemas with a required const property becomes a union', async () => {
    const contract = await readContract(
      { source: { path: 'order.schema.json' } },
      { read: fixture },
    )
    const payment = (contract.types.get('Order') as ObjectType).fields.find(
      f => f.name === 'payment',
    )
    expect(payment?.type).toEqual({ kind: 'ref', name: 'OrderPayment' })
    const union = contract.types.get('OrderPayment') as UnionType
    expect(union).toMatchObject({
      kind: 'union',
      discriminator: 'type',
      members: { card: 'Card', bank: 'Bank' },
    })
  })

  test('members with no such property stop the run with the error of today', async () => {
    const error = await failure(
      read('payment.schema.json', {
        $schema: SCHEMA_2020,
        properties: { pay: { oneOf: [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }] } },
        $defs: {
          A: { type: 'object', properties: { a: { type: 'string' } } },
          B: { type: 'object', properties: { b: { type: 'string' } } },
        },
      }),
    )
    expect(error.message).toContain('x-millwork: codec:<name>')
  })

  test('a property that is not required in each member gives no discriminator', async () => {
    const error = await failure(
      read('payment.schema.json', {
        $schema: SCHEMA_2020,
        properties: { pay: { anyOf: [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }] } },
        $defs: {
          A: { type: 'object', required: ['k'], properties: { k: { const: 'a' } } },
          B: { type: 'object', properties: { k: { const: 'b' } } },
        },
      }),
    )
    expect(error.message).toContain('needs a discriminator')
  })
})

describe('FR-5: entities come only from marks', () => {
  test('an object with an id and no mark is a shape', async () => {
    const contract = await readContract(
      { source: { path: 'order.schema.json' } },
      { read: fixture },
    )
    expect(contract.types.get('Customer')).toMatchObject({
      classified: 'shape',
      rule: 'shape: default',
    })
  })

  test('an object with x-millwork: entity is an entity and gets a WarpDrive schema', async () => {
    const contract = await readContract(
      { source: { path: 'order.schema.json' } },
      { read: fixture },
    )
    expect(contract.types.get('Order')).toMatchObject({
      classified: 'entity',
      rule: 'mark: contract',
    })
    const output = await generate(
      { source: { path: 'order.schema.json' }, dates: '@millwork-ts/temporal' },
      { read: fixture, format: text => text },
    )
    expect(output.get('schemas.ts')).toContain("type: 'order'")
  })
})

describe('FR-6: no operation output for JSON Schema', () => {
  test('all targets give the files with no operations', async () => {
    const output = await generate(
      { source: { path: 'order.schema.json' }, dates: '@millwork-ts/temporal' },
      { read: fixture, format: text => text },
    )
    expect([...output.keys()].sort()).toEqual([
      'enums.ts',
      'index.ts',
      'mocks.ts',
      'register.ts',
      'schemas.ts',
      'structures.ts',
      'validators.ts',
      'wire.ts',
    ])
    const mocks = output.get('mocks.ts')!
    expect(mocks).toContain('export const orderFactory')
    expect(mocks).not.toContain('openapi')
    expect(mocks).not.toContain('Harness')
    expect(mocks).not.toContain('harnesses')
  })
})

describe('FR-7: read the JSON Schema annotations', () => {
  test('the first item of examples is the example, and the mock factory uses it', async () => {
    const contract = await readContract(
      { source: { path: 'order.schema.json' } },
      { read: fixture },
    )
    const number = (contract.types.get('Order') as ObjectType).fields.find(f => f.name === 'number')
    expect(number?.example).toBe('A-1')
    const output = await generate(
      { source: { path: 'order.schema.json' }, dates: '@millwork-ts/temporal' },
      { read: fixture, format: text => text },
    )
    expect(output.get('mocks.ts')).toContain("number: 'A-1'")
  })

  test('example comes before examples', async () => {
    const contract = await read('a.schema.json', {
      $schema: SCHEMA_2020,
      properties: { a: { type: 'string', example: 'x', examples: ['y'] } },
    })
    expect((contract.types.get('A') as ObjectType).fields[0]?.example).toBe('x')
  })
})

describe('the same output as an OpenAPI file with the same schemas', () => {
  test('enums, structures, validators and wire are the same', async () => {
    const text = fixture('order.schema.json')
    const json = JSON.parse(text) as { properties: Record<string, object> } & Record<
      string,
      unknown
    >
    const { $defs, $schema: _, 'x-millwork': mark, description, ...root } = json
    const order = { ...root, properties: json.properties, 'x-millwork': mark, description }
    const payment = order.properties['payment']
    const schemas = {
      ...($defs as object),
      Order: {
        ...order,
        properties: {
          ...order.properties,
          payment: { ...payment, discriminator: { propertyName: 'type' } },
        },
      },
    }
    const openapi = JSON.stringify({
      openapi: '3.1.0',
      info: { title: 'Orders' },
      paths: {},
      components: { schemas },
    }).replaceAll('#/$defs/', '#/components/schemas/')
    const options = { dates: '@millwork-ts/temporal', classify: {} }
    const fromSchema = await generate(
      { source: { path: 'order.schema.json' }, ...options },
      { read: fixture, format: t => t },
    )
    const fromOpenApi = await generate(
      { source: { path: 'order.openapi.json' }, ...options },
      { read: () => openapi, format: t => t },
    )
    for (const file of ['enums.ts', 'structures.ts', 'validators.ts', 'wire.ts']) {
      const body = (map: Map<string, string>) => map.get(file)!.split('\n').slice(1).join('\n')
      expect(body(fromSchema), file).toBe(body(fromOpenApi))
    }
  })
})

describe('NFR-1: no network', () => {
  afterEach(() => vi.unstubAllGlobals())

  test('the reader opens no network connection', async () => {
    const fetch = vi.fn(() => {
      throw new Error('the network is blocked')
    })
    vi.stubGlobal('fetch', fetch)
    await generate(
      { source: { path: 'order.schema.json' }, dates: '@millwork-ts/temporal' },
      { read: fixture, format: text => text },
    )
    expect(fetch).not.toHaveBeenCalled()
  })
})
