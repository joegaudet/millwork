// Shared set-up for the adapter tests: real stores in both modes, with the Millwork
// Transformations registered. The signal hooks are no-ops (see spikes/-store.ts); the Ember
// example app checks reactivity.
import { recordIdentifierFor } from '@warp-drive/core'
import type { Store } from '@warp-drive/core'
import type {
  ObjectSchema,
  PolarisResourceSchema,
  ResourceSchema,
} from '@warp-drive/core/types/schema/fields'
import { useLegacyStore } from '@warp-drive/legacy'
import { JSONAPICache } from '@warp-drive/json-api'

import { transformations } from '../src/index.js'
import { polarisStore, push, resource } from './spikes/-store.js'

export { push, resource }

type Schemas = Array<ResourceSchema | ObjectSchema>

/** A Polaris-mode store: records are immutable, and `checkout` gives an editable copy. */
export function polaris(schemas: Array<PolarisResourceSchema | ObjectSchema>) {
  return polarisStore({ schemas, transformations: transformations() })
}

/** A legacy-mode store (`useLegacyStore`): a `withDefaults` record is editable. */
export function legacy(schemas: Schemas) {
  const Store = useLegacyStore({
    linksMode: true,
    cache: JSONAPICache,
    schemas,
    transformations: transformations(),
  })
  return new Store()
}

/** The local and remote raw values of one field, and the changed fields. */
export function cacheOf(store: Store, record: object, field: string) {
  const key = recordIdentifierFor(record)
  return {
    local: store.cache.getAttr(key, field),
    remote: store.cache.getRemoteAttr(key, field),
    changed: Object.keys(store.cache.changedAttrs(key)),
  }
}
