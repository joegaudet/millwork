// WarpDrive against a real FastAPI server: the example app of python/millwork-fastapi, served
// by uvicorn on a new SQLite file. The store is a real one: JSONAPICache, a RequestManager with
// Fetch, and the request builders of @warp-drive/utilities/json-api. Run it with
// `pnpm test:fastapi`; it needs uv on the PATH.
import { CacheHandler, Fetch, RequestManager, recordIdentifierFor } from '@warp-drive/core'
import type { Store } from '@warp-drive/core'
import { checkout } from '@warp-drive/core/reactive'
import type { ReactiveDataDocument } from '@warp-drive/core/reactive'
import type { Handler } from '@warp-drive/core/request'
import type { ApiError } from '@warp-drive/core/types/spec/error'
import type {
  LinksModeBelongsToField,
  LinksModeHasManyField,
  PolarisResourceSchema,
  ResourceSchema,
} from '@warp-drive/core/types/schema/fields'
import type { Type } from '@warp-drive/core/types/symbols'
import { useLegacyStore } from '@warp-drive/legacy'
import { withDefaults } from '@warp-drive/legacy/model/migration-support'
import { JSONAPICache } from '@warp-drive/json-api'
import { setBuildURLConfig } from '@warp-drive/utilities'
import {
  createRecord,
  deleteRecord,
  findRecord,
  query,
  serializePatch,
  serializeResources,
  updateRecord,
} from '@warp-drive/utilities/json-api'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { polarisStore } from '../spikes/-store.js'
import { startExampleApp } from './-server.js'
import type { ExampleApp } from './-server.js'

const JSONAPI = 'application/vnd.api+json'

type Person = {
  id: string | null
  name: string
  age: number | null
  computers: Computer[]
  [Type]: 'person'
}
type Computer = { id: string | null; serial: string; owner: Person | null; [Type]: 'computer' }

type Sent = { method: string; url: string; accept: string | null; body: unknown }
type ErrorObject = { status?: string; code?: string; source?: Record<string, string> }
type RequestError = Error & { status: number; content?: { errors?: ErrorObject[] } }

// Sync relationships in links mode: the only kind that a Polaris record can edit.
const computers: LinksModeHasManyField = {
  kind: 'hasMany',
  name: 'computers',
  type: 'computer',
  options: { async: false, inverse: 'owner', linksMode: true },
}
const owner: LinksModeBelongsToField = {
  kind: 'belongsTo',
  name: 'owner',
  type: 'person',
  options: { async: false, inverse: 'computers', linksMode: true },
}

const polarisSchemas: PolarisResourceSchema[] = [
  {
    type: 'person',
    identity: { kind: '@id', name: 'id' },
    fields: [{ kind: 'field', name: 'name' }, { kind: 'field', name: 'age' }, computers],
  },
  {
    type: 'computer',
    identity: { kind: '@id', name: 'id' },
    fields: [{ kind: 'field', name: 'serial' }, owner],
  },
]

let app: ExampleApp
let sent: Sent[] = []

/**
 * The handler that an app puts before Fetch: the request builders do not set a body, so the
 * test sets it and this handler gives it the JSON:API media type. It also records each request.
 */
const JsonApiBody: Handler = {
  request(context, next) {
    const { request } = context
    const body = typeof request.body === 'string' ? JSON.parse(request.body) : undefined
    const headers = new Headers(request.headers)
    sent.push({
      method: request.method ?? 'GET',
      url: request.url ?? '',
      accept: headers.get('Accept'),
      body,
    })
    if (body !== undefined) headers.set('Content-Type', JSONAPI)
    return next({ ...request, headers })
  },
}

function store(): Store {
  const created = polarisStore({ schemas: polarisSchemas })
  created.requestManager = new RequestManager().use([JsonApiBody, Fetch]).useCache(CacheHandler)
  return created
}

async function send(method: string, path: string, body?: unknown) {
  const response = await fetch(`${app.url}${path}`, {
    method,
    headers: { 'Content-Type': JSONAPI, Accept: JSONAPI },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return {
    status: response.status,
    document: response.status === 204 ? null : await response.json(),
  }
}

async function seed() {
  const post = async (path: string, body: unknown) => {
    const { status, document } = await send('POST', path, body)
    if (status !== 201) throw new Error(`Seed POST ${path}: ${status} ${JSON.stringify(document)}`)
  }
  const people: Array<[string, number]> = [
    ['Ada', 36],
    ['Grace', 45],
    ['Linus', 28],
    ['Margaret', 33],
    ['Kid', 9],
  ]
  for (const [name, age] of people) {
    await post('/people', { data: { type: 'person', attributes: { name, age } } })
  }
  const machines: Array<[string, string]> = [
    ['X1', '1'],
    ['X2', '1'],
    ['Y1', '2'],
  ]
  for (const [serial, ownerId] of machines) {
    await post('/computers', {
      data: {
        type: 'computer',
        attributes: { serial },
        relationships: { owner: { data: { type: 'person', id: ownerId } } },
      },
    })
  }
}

async function rejection(promise: Promise<unknown>): Promise<RequestError> {
  try {
    await promise
  } catch (error) {
    return error as RequestError
  }
  throw new Error('The request did not fail')
}

beforeAll(async () => {
  app = await startExampleApp()
  setBuildURLConfig({ host: app.url, namespace: '' })
  await seed()
})

afterAll(async () => {
  await app?.stop()
})

// The reads run first: the writes below add people.
describe('reads', () => {
  test('findRecord with include', async () => {
    sent = []
    const s = store()
    const { content } = await s.request(findRecord<Person>('person', '1', { include: 'computers' }))
    const ada = content.data!
    expect(sent).toEqual([
      {
        method: 'GET',
        url: `${app.url}/people/1?include=computers`,
        accept: JSONAPI,
        body: undefined,
      },
    ])
    expect(ada.name).toBe('Ada')
    expect(ada.age).toBe(36)
    expect(ada.computers.map(computer => computer.serial)).toEqual(['X1', 'X2'])
    // The included resources are in the cache.
    expect(s.peekRecord<Computer>({ type: 'computer', id: '2' })?.serial).toBe('X2')
  })

  test('query with filter, sort, sparse fields and a page, then the next page', async () => {
    sent = []
    const s = store()
    const filter = JSON.stringify([{ name: 'age', op: 'ge', val: 18 }])
    const { content } = await s.request(
      query<Person>('person', {
        filter,
        sort: '-age',
        'fields[person]': 'name',
        'page[size]': 2,
        'page[number]': 1,
      }),
    )
    const first = content as ReactiveDataDocument<Person[]>
    expect(first.data!.map(person => person.name)).toEqual(['Grace', 'Ada'])
    // Sparse fields: the server did not send `age`.
    expect(s.cache.getAttr(recordIdentifierFor(first.data![0]), 'age')).toBeUndefined()
    expect(first.meta).toMatchObject({ total: 4, count: 4, totalPages: 2 })
    expect(first.links!.prev).toBeNull()

    const next = new URL(String(first.links!.next))
    expect(Object.fromEntries(next.searchParams)).toEqual({
      filter,
      sort: '-age',
      'fields[person]': 'name',
      'page[size]': '2',
      'page[number]': '2',
    })

    const second = (await first.next()) as ReactiveDataDocument<Person[]>
    // next() sends the link as it is, with no Accept header.
    expect(sent.at(-1)!.url).toBe(String(first.links!.next))
    expect(second.data!.map(person => person.name)).toEqual(['Margaret', 'Linus'])
    expect(second.meta).toMatchObject({ total: 4 })
    expect(second.links!.next).toBeNull()
    const params = (link: unknown) => Object.fromEntries(new URL(String(link)).searchParams)
    expect(params(second.links!.prev)).toEqual(params(first.links!.self))
  })

  test('an unknown sort field rejects with a 400 that names the parameter', async () => {
    const s = store()
    const error = await rejection(s.request(query('person', { sort: 'nope' })))
    expect(error.status).toBe(400)
    expect(error.content?.errors).toEqual([
      expect.objectContaining({
        status: '400',
        code: 'invalid_sort',
        source: { parameter: 'sort' },
      }),
    ])
  })
})

describe('writes', () => {
  test('createRecord: POST of serializeResources', async () => {
    sent = []
    const s = store()
    const record = s.createRecord<Person>('person', { name: 'Dee', age: 20 })
    const key = recordIdentifierFor(record)
    const request = createRecord(record)
    request.body = JSON.stringify(serializeResources(s.cache, key))
    await s.request(request)

    const [post] = sent
    expect(post).toMatchObject({ method: 'POST', url: `${app.url}/people`, accept: JSONAPI })
    // WarpDrive sends "id": null and a lid.
    expect(post.body).toMatchObject({
      data: { type: 'person', id: null, lid: key.lid, attributes: { name: 'Dee', age: 20 } },
    })
    expect(record.id).toMatch(/^\d+$/)
    expect(s.cache.isNew(key)).toBe(false)
    const saved = await send('GET', `/people/${record.id}`)
    expect(saved.document.data.attributes).toEqual({ name: 'Dee', age: 20 })
  })

  test('updateRecord: PATCH of the changed attributes only', async () => {
    sent = []
    const s = store()
    const { content } = await s.request(findRecord<Person>('person', '3'))
    const linus = content.data!
    const editable = await checkout<Person>(linus)
    editable.age = 29
    const key = recordIdentifierFor(editable)
    const request = updateRecord(editable, { patch: true })
    request.body = JSON.stringify(serializePatch(s.cache, key))
    await s.request(request)

    const patch = sent.at(-1)!
    expect(patch).toMatchObject({ method: 'PATCH', url: `${app.url}/people/3` })
    expect(patch.body).toEqual({ data: { type: 'person', id: '3', attributes: { age: 29 } } })
    expect(s.cache.hasChangedAttrs(key)).toBe(false)
    expect(linus.age).toBe(29)
    const saved = await send('GET', '/people/3')
    expect(saved.document.data.attributes).toEqual({ name: 'Linus', age: 29 })
  })

  test('updateRecord: PATCH of a to-one relationship, with no attributes', async () => {
    sent = []
    const s = store()
    const { content } = await s.request(findRecord<Computer>('computer', '3', { include: 'owner' }))
    const computer = content.data!
    const linus = (await s.request(findRecord<Person>('person', '3'))).content.data!
    const editable = await checkout<Computer>(computer)
    editable.owner = linus
    const request = updateRecord(editable, { patch: true })
    request.body = JSON.stringify(serializePatch(s.cache, recordIdentifierFor(editable)))
    await s.request(request)

    expect(sent.at(-1)!.body).toEqual({
      data: {
        type: 'computer',
        id: '3',
        relationships: { owner: { data: { type: 'person', id: '3' } } },
      },
    })
    const saved = await send('GET', '/people/3?include=computers')
    expect(saved.document.data.relationships.computers.data).toEqual([
      { type: 'computer', id: '3' },
    ])
  })

  test('deleteRecord: DELETE, 204 with no body', async () => {
    sent = []
    const created = await send('POST', '/people', {
      data: { type: 'person', attributes: { name: 'Temp' } },
    })
    const id: string = created.document.data.id
    const s = store()
    const { content } = await s.request(findRecord<Person>('person', id))
    const record = content.data!
    const key = recordIdentifierFor(record)
    await s.request(deleteRecord(record))

    expect(sent.at(-1)).toMatchObject({ method: 'DELETE', url: `${app.url}/people/${id}` })
    expect(s.cache.isDeletionCommitted(key)).toBe(true)
    expect((await send('GET', `/people/${id}`)).status).toBe(404)
  })
})

describe('validation errors', () => {
  test('a 422 puts the errors in the cache, keyed by the record', async () => {
    const s = store()
    const record = s.createRecord<Person>('person', { name: ' ', age: -1 })
    const key = recordIdentifierFor(record)
    const request = createRecord(record)
    request.body = JSON.stringify(serializeResources(s.cache, key))
    const error = await rejection(s.request(request))

    expect(error.status).toBe(422)
    const errors = s.cache.getErrors(key) as ApiError[]
    expect(errors.map(item => [item.status, item.source?.pointer])).toEqual([
      ['422', '/data/attributes/name'],
      ['422', '/data/attributes/age'],
    ])
    expect(s.cache.isNew(key)).toBe(true)
  })

  test('a 422 gives a legacy-mode record its errors per attribute', async () => {
    const schemas: ResourceSchema[] = [
      withDefaults({
        type: 'person',
        fields: [
          { kind: 'attribute', name: 'name' },
          { kind: 'attribute', name: 'age' },
          { ...computers, options: { async: false, inverse: 'owner' } },
        ],
      }),
      withDefaults({
        type: 'computer',
        fields: [
          { kind: 'attribute', name: 'serial' },
          { ...owner, options: { async: false, inverse: 'computers' } },
        ],
      }),
    ]
    const Legacy = useLegacyStore({
      linksMode: true,
      cache: JSONAPICache,
      schemas,
      handlers: [JsonApiBody],
    })
    const s = new Legacy()
    type LegacyPerson = Person & {
      isValid: boolean
      errors: { errorsFor(name: string): Array<{ attribute: string; message: string }> }
    }
    // A legacy createRecord asks an adapter for an id, and there is no Ember app here: so edit.
    const { content } = await s.request(findRecord<LegacyPerson>('person', '2'))
    const record = content.data!
    // A template reads these before the save; the errors object then follows the cache.
    expect(record.isValid).toBe(true)
    expect([...record.errors.errorsFor('name')]).toEqual([])
    record.name = ''
    const request = updateRecord(record, { patch: true })
    request.body = JSON.stringify(serializePatch(s.cache, recordIdentifierFor(record)))
    const error = await rejection(s.request(request))

    expect(error.status).toBe(422)
    expect(record.isValid).toBe(false)
    expect([...record.errors.errorsFor('name')]).toEqual([
      { attribute: 'name', message: 'Value error, must not be blank' },
    ])
    expect([...record.errors.errorsFor('age')]).toEqual([])
  })
})
