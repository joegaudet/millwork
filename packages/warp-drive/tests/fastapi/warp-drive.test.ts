// WarpDrive against a real FastAPI server: the example app of python/millwork-fastapi, served
// by uvicorn on a new SQLite file. The store is a real one: JSONAPICache, a RequestManager with
// Fetch, the request builders of @warp-drive/utilities/json-api, and the Millwork fields and
// Transformations. Run it with `pnpm test:fastapi`; it needs uv on the PATH.
//
// Node 22 has no global Temporal. The polyfill puts one on `globalThis`, as an app does.
import 'temporal-polyfill/global'

import { Decimal, Money } from '@millwork-ts/core'
import type { LatLng } from '@millwork-ts/core'
import { codecs as temporal } from '@millwork-ts/temporal'
import { CacheHandler, Fetch, RequestManager, recordIdentifierFor } from '@warp-drive/core'
import type { Store } from '@warp-drive/core'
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

import { checkout, registerCodecs, transformations, valueField } from '../../src/index.js'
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
type Invoice = {
  id: string | null
  number: string
  total: Money
  rate: Decimal
  due: Temporal.PlainDate
  issued: Temporal.Instant
  cutoff: Temporal.PlainTime | undefined
  reference: string
  origin: LatLng | undefined
  link: URL | undefined
  [Type]: 'invoice'
}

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

// The date codecs come from a date package. transformations() reads the registry when it runs.
registerCodecs(temporal)

/** The invoice of the example app, with a Millwork value field for each wire form. */
const invoice: PolarisResourceSchema = {
  type: 'invoice',
  identity: { kind: '@id', name: 'id' },
  fields: [
    { kind: 'field', name: 'number' },
    valueField('total', 'money', { wire: 'decimal' }),
    valueField('rate', 'decimal'),
    valueField('due', 'date'),
    valueField('issued', 'datetime'),
    valueField('cutoff', 'time'),
    valueField('reference', 'uuid'),
    valueField('origin', 'latlng'),
    valueField('link', 'url'),
  ],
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
  invoice,
]

let app: ExampleApp
let sent: Sent[] = []

const BIG = '12345678901234567890.123456789'

/** The seed invoices (ids 1, 2 and 3), in the wire form of the Millwork codecs. */
const INVOICES = {
  '1': {
    number: 'A-1',
    total: { amount: '19.99', currency: 'USD' },
    rate: '0.10',
    due: '2026-12-01',
    issued: '2026-12-01T14:30:00Z',
    cutoff: '17:00:00',
    reference: '6f9619ff-8b86-d011-b42d-00c04fc964ff',
    origin: { lat: 43.6532, lng: -79.3832 },
    link: 'https://example.com/invoices/1',
  },
  '2': {
    number: 'A-2',
    total: { amount: '12345678901234567890.12', currency: 'USD' },
    rate: BIG,
    due: '2027-01-15',
    issued: '2027-01-01T04:30:00.123000Z',
    cutoff: null,
    reference: '1b4e28ba-2fa1-41d2-883f-0016d3cca427',
    origin: null,
    link: null,
  },
  '3': {
    number: 'B-1',
    total: { amount: '5.00', currency: 'EUR' },
    rate: '0.0000001',
    due: '2026-11-30',
    issued: '2026-11-30T09:00:00Z',
    cutoff: '09:15:30.250000',
    reference: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    origin: { lat: -33.8688, lng: 151.2093 },
    link: 'mailto:billing@example.com',
  },
}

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
  const created = polarisStore({ schemas: polarisSchemas, transformations: transformations() })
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
  for (const attributes of Object.values(INVOICES)) {
    await post('/invoices', { data: { type: 'invoice', attributes } })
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

// Millwork's own fields on the wire of millwork-fastapi: the money, decimal, date, datetime,
// time, uuid, latlng and url codecs. The server schema uses millwork_fastapi.types.
describe('Millwork values', () => {
  const attributesOf = async (id: string) =>
    (await send('GET', `/invoices/${id}`)).document.data.attributes as Record<string, unknown>

  test('findRecord gives the Millwork values', async () => {
    const s = store()
    const { content } = await s.request(findRecord<Invoice>('invoice', '1'))
    const record = content.data!

    expect(record.total).toBeInstanceOf(Money)
    expect(record.total.toDecimalString()).toBe('19.99')
    expect(record.total.currency).toBe('USD')
    expect(record.rate).toBeInstanceOf(Decimal)
    expect(record.rate.toString()).toBe('0.10')
    expect(record.due).toBeInstanceOf(Temporal.PlainDate)
    expect(record.due.toString()).toBe('2026-12-01')
    expect(record.issued).toBeInstanceOf(Temporal.Instant)
    expect(record.issued.toString()).toBe('2026-12-01T14:30:00Z')
    expect(record.cutoff).toBeInstanceOf(Temporal.PlainTime)
    expect(record.cutoff!.toString()).toBe('17:00:00')
    expect(record.reference).toBe('6f9619ff-8b86-d011-b42d-00c04fc964ff')
    expect(record.origin).toEqual({ lat: 43.6532, lng: -79.3832 })
    expect(Object.isFrozen(record.origin)).toBe(true)
    expect(record.link).toBeInstanceOf(URL)
    expect(record.link!.href).toBe('https://example.com/invoices/1')
    // A value is the same object on each read, while the raw value stays.
    expect(record.total).toBe(record.total)

    const third = (await s.request(findRecord<Invoice>('invoice', '3'))).content.data!
    // The server writes 1E-7 as the plain "0.0000001", and a time keeps its fraction.
    expect(third.rate.toString()).toBe('0.0000001')
    expect(third.cutoff!.toString()).toBe('09:15:30.25')
    expect(third.total.toDecimalString()).toBe('5.00')
    expect(third.link!.href).toBe('mailto:billing@example.com')
    // A codec hydrates null to undefined.
    const second = (await s.request(findRecord<Invoice>('invoice', '2'))).content.data!
    expect([second.cutoff, second.origin, second.link]).toEqual([undefined, undefined, undefined])
  })

  test('query with a filter on a date, a sort on a datetime and sparse fields', async () => {
    const s = store()
    const filter = JSON.stringify([{ name: 'due', op: 'ge', val: '2026-12-01' }])
    const { content } = await s.request(
      query<Invoice>('invoice', { filter, sort: '-issued', 'fields[invoice]': 'total,issued' }),
    )
    const records = (content as ReactiveDataDocument<Invoice[]>).data!
    expect(records.map(record => record.id)).toEqual(['2', '1'])
    expect(records.map(record => record.total.toDecimalString())).toEqual([
      '12345678901234567890.12',
      '19.99',
    ])
    expect(records.map(record => record.issued.toString())).toEqual([
      '2027-01-01T04:30:00.123Z',
      '2026-12-01T14:30:00Z',
    ])

    // A datetime filter with an offset: 09:30-05:00 is 14:30Z, the time of invoice 1.
    const before = JSON.stringify([{ name: 'issued', op: 'lt', val: '2026-12-01T09:30:00-05:00' }])
    const earlier = await s.request(query<Invoice>('invoice', { filter: before }))
    const found = (earlier.content as ReactiveDataDocument<Invoice[]>).data!
    expect(found.map(record => record.number)).toEqual(['B-1'])
  })

  test('updateRecord sends the wire form of each changed value; the server keeps it', async () => {
    sent = []
    const s = store()
    const record = (await s.request(findRecord<Invoice>('invoice', '1'))).content.data!
    const editable = await checkout<Invoice>(record)
    editable.total = Money.fromDecimal('25.5', 'USD')
    editable.rate = Decimal.from('0.25')
    editable.due = Temporal.PlainDate.from('2026-12-15')
    editable.issued = Temporal.Instant.from('2026-12-02T09:00:00-05:00')
    editable.cutoff = Temporal.PlainTime.from('08:30')
    editable.reference = 'C56A4180-65AA-42EC-A945-5FD21DEC0538'
    editable.origin = Object.freeze({ lat: 45.5017, lng: -73.5673 })
    editable.link = new URL('https://Example.com/a b')
    const key = recordIdentifierFor(editable)
    const request = updateRecord(editable, { patch: true })
    request.body = JSON.stringify(serializePatch(s.cache, key))
    await s.request(request)

    const wire = {
      total: { amount: '25.50', currency: 'USD' },
      rate: '0.25',
      due: '2026-12-15',
      issued: '2026-12-02T14:00:00Z',
      cutoff: '08:30:00',
      reference: 'c56a4180-65aa-42ec-a945-5fd21dec0538',
      origin: { lat: 45.5017, lng: -73.5673 },
      link: 'https://example.com/a%20b',
    }
    expect(sent.at(-1)).toMatchObject({ method: 'PATCH', url: `${app.url}/invoices/1` })
    expect(sent.at(-1)!.body).toEqual({ data: { type: 'invoice', id: '1', attributes: wire } })
    expect(s.cache.hasChangedAttrs(key)).toBe(false)
    expect(record.rate.toString()).toBe('0.25')
    expect(record.total.toDecimalString()).toBe('25.50')
    expect(await attributesOf('1')).toEqual({ number: 'A-1', ...wire })

    // An equal value is no change: 0.250 equals 0.25, so nothing is sent.
    const again = await checkout<Invoice>(record)
    again.rate = Decimal.from('0.250')
    expect(s.cache.hasChangedAttrs(recordIdentifierFor(again))).toBe(false)
  })

  test('createRecord: POST of serializeResources; the server keeps each value', async () => {
    sent = []
    const s = store()
    const record = s.createRecord<Invoice>('invoice', {
      number: 'C-1',
      total: Money.fromDecimal('0.10', 'CAD'),
      rate: Decimal.from('0.10'),
      due: Temporal.PlainDate.from('2027-02-28'),
      issued: Temporal.Instant.from('2027-02-01T12:00:00Z'),
      cutoff: Temporal.PlainTime.from('08:00'),
      reference: '9c5b94b1-35ad-49bb-b118-8e8fc24abf80',
      origin: Object.freeze({ lat: 0, lng: -180 }),
      link: new URL('tel:+15551234567'),
    })
    const key = recordIdentifierFor(record)
    const request = createRecord(record)
    request.body = JSON.stringify(serializeResources(s.cache, key))
    await s.request(request)

    const wire = {
      number: 'C-1',
      total: { amount: '0.10', currency: 'CAD' },
      rate: '0.10',
      due: '2027-02-28',
      issued: '2027-02-01T12:00:00Z',
      cutoff: '08:00:00',
      reference: '9c5b94b1-35ad-49bb-b118-8e8fc24abf80',
      origin: { lat: 0, lng: -180 },
      link: 'tel:+15551234567',
    }
    expect(sent.at(-1)).toMatchObject({ method: 'POST', url: `${app.url}/invoices` })
    expect(sent.at(-1)!.body).toMatchObject({
      data: { type: 'invoice', id: null, lid: key.lid, attributes: wire },
    })
    expect(record.id).toMatch(/^\d+$/)
    expect(s.cache.isNew(key)).toBe(false)
    expect(await attributesOf(record.id!)).toEqual(wire)

    const fresh = store()
    const read = (await fresh.request(findRecord<Invoice>('invoice', record.id!))).content.data!
    expect(read.total.equals(record.total)).toBe(true)
    expect(read.rate.toString()).toBe('0.10')
    expect(read.due.equals(record.due)).toBe(true)
    expect(read.issued.equals(record.issued)).toBe(true)
    expect(read.cutoff!.equals(record.cutoff!)).toBe(true)
    expect(read.origin).toEqual({ lat: 0, lng: -180 })
    expect(read.link!.href).toBe('tel:+15551234567')
  })

  test('precision survives the trip both ways', async () => {
    sent = []
    const s = store()
    const record = (await s.request(findRecord<Invoice>('invoice', '2'))).content.data!
    expect(record.rate.toString()).toBe(BIG)
    expect(record.total.toDecimalString()).toBe('12345678901234567890.12')
    expect(record.issued.epochMilliseconds % 1000).toBe(123)

    const editable = await checkout<Invoice>(record)
    editable.rate = Decimal.from('98765432109876543210.987654321')
    editable.total = Money.fromDecimal('98765432109876543210.98', 'USD')
    editable.issued = Temporal.Instant.from('2027-01-01T04:30:00.456789Z')
    const request = updateRecord(editable, { patch: true })
    request.body = JSON.stringify(serializePatch(s.cache, recordIdentifierFor(editable)))
    await s.request(request)

    expect(sent.at(-1)!.body).toEqual({
      data: {
        type: 'invoice',
        id: '2',
        attributes: {
          rate: '98765432109876543210.987654321',
          total: { amount: '98765432109876543210.98', currency: 'USD' },
          issued: '2027-01-01T04:30:00.456789Z',
        },
      },
    })
    expect(await attributesOf('2')).toMatchObject({
      rate: '98765432109876543210.987654321',
      total: { amount: '98765432109876543210.98', currency: 'USD' },
      issued: '2027-01-01T04:30:00.456789Z',
    })
    const fresh = store()
    const read = (await fresh.request(findRecord<Invoice>('invoice', '2'))).content.data!
    expect(read.rate.toString()).toBe('98765432109876543210.987654321')
    expect(read.total.toDecimalString()).toBe('98765432109876543210.98')
    expect(read.issued.toString()).toBe('2027-01-01T04:30:00.456789Z')
  })
})
