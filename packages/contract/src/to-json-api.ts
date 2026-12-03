import is from '@sindresorhus/is'

/** One relation of an entity in the map. */
export interface RelationEntry {
  /** The target entity name in the map. */
  readonly target: string
  readonly many: boolean
}

/** One entity: its JSON:API resource type and its relations by field name. */
export interface EntityEntry {
  readonly type: string
  /** The id field. The default is `id`. */
  readonly id?: string
  readonly relations: Readonly<Record<string, RelationEntry>>
}

/** The entity data that codegen writes (ADR 0017). The walker needs nothing else. */
export type EntityMap = Readonly<Record<string, EntityEntry>>

/** A JSON:API resource identifier. */
export interface Identifier {
  type: string
  id: string
}

/** A JSON:API resource object. */
export interface ResourceObject extends Identifier {
  attributes: Record<string, unknown>
  relationships: Record<string, { data: Identifier | Identifier[] | null }>
}

/** The JSON:API document that `toJsonApi` gives. */
export interface JsonApiDocument {
  data: ResourceObject | ResourceObject[] | null
  included: ResourceObject[]
}

function entryOf(map: EntityMap, name: string): EntityEntry {
  const entry = map[name]
  if (!entry) throw new TypeError(`[millwork] the contract has no entity named "${name}"`)
  return entry
}

/**
 * Turns a REST or GraphQL response body into a JSON:API document, with the entity map. An
 * embedded entity becomes a relationship and an `included` member. An entity that is in two
 * places is included once. A relation that is only an id gives an identifier.
 */
export function toJsonApi(map: EntityMap, entity: string, body: unknown): JsonApiDocument {
  const included = new Map<string, ResourceObject>()

  const identifier = (name: string, value: unknown): Identifier | null => {
    if (is.nullOrUndefined(value)) return null
    const entry = entryOf(map, name)
    if (is.string(value) || is.number(value)) return { type: entry.type, id: String(value) }
    const resource = toResource(name, value as Record<string, unknown>)
    const key = `${resource.type}\u0000${resource.id}`
    if (!included.has(key)) included.set(key, resource)
    return { type: resource.type, id: resource.id }
  }

  const toResource = (name: string, object: Record<string, unknown>): ResourceObject => {
    const entry = entryOf(map, name)
    const idKey = entry.id ?? 'id'
    const attributes: Record<string, unknown> = {}
    const relationships: ResourceObject['relationships'] = {}
    for (const [key, value] of Object.entries(object)) {
      if (key === idKey || key === '__typename') continue
      const relation = entry.relations[key]
      if (!relation) {
        attributes[key] = value
      } else if (relation.many) {
        const list = is.array(value) ? value : []
        relationships[key] = {
          data: list.map(item => identifier(relation.target, item)).filter(i => i !== null),
        }
      } else {
        relationships[key] = { data: identifier(relation.target, value) }
      }
    }
    return { type: entry.type, id: String(object[idKey]), attributes, relationships }
  }

  entryOf(map, entity)
  const top = (value: unknown): ResourceObject =>
    toResource(entity, value as Record<string, unknown>)
  const data = is.array(body) ? body.map(top) : is.nullOrUndefined(body) ? null : top(body)
  // The primary data is not also in `included`.
  const primary = new Set(
    (is.array(data) ? data : data ? [data] : []).map(r => `${r.type}\u0000${r.id}`),
  )
  return { data, included: [...included].filter(([key]) => !primary.has(key)).map(([, r]) => r) }
}

/** The value of one root field of a GraphQL response. It throws on errors with no data. */
function graphqlData(content: unknown, field: string): unknown {
  const body = (content ?? {}) as {
    data?: Record<string, unknown> | null
    errors?: Array<{ message?: string }>
  }
  if (!body.data && is.array(body.errors) && body.errors.length > 0) {
    throw new Error(`[millwork] GraphQL: ${body.errors[0]?.message ?? 'error'}`)
  }
  return body.data?.[field]
}

/** The parts of a WarpDrive request context that the handler reads. */
export interface ContractRequestContext {
  readonly request: { readonly options?: Readonly<Record<string, unknown>> }
}

/**
 * A WarpDrive RequestManager handler. A request with `options.contract` (an entity name) gets
 * its response content as a JSON:API document, so the JSON:API cache can store it. With
 * `options.graphql` (a root field name), it reads that field of the GraphQL `data`. Put it
 * before `Fetch`: `manager.use([contractHandler(entities), Fetch])`.
 */
export function contractHandler(map: EntityMap) {
  return {
    // `T` is the content type that the caller asks for. The handler gives a JSON:API document
    // for a contract request and the response document for any other request; WarpDrive takes
    // both. The structural types keep WarpDrive out of this package.
    /** Runs the next handler, then changes the content of a contract request. */
    async request<T>(
      context: ContractRequestContext,
      next: (request: ContractRequestContext['request']) => PromiseLike<{ content?: unknown }>,
    ): Promise<T> {
      const entity = context.request.options?.['contract']
      const response = await next(context.request)
      if (!is.string(entity)) return response as T
      const field = context.request.options?.['graphql']
      const content = is.string(field) ? graphqlData(response.content, field) : response.content
      return toJsonApi(map, entity, content) as T
    },
  }
}
