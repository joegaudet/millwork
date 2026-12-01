import { transformations } from '@millwork-ts/warp-drive'
import { useLegacyStore } from '@warp-drive/legacy'
import { JSONAPICache } from '@warp-drive/json-api'
import { InvoiceSchema, OrderSchema } from 'example-ember-app/schemas'

const Store = useLegacyStore({
  linksMode: true,
  cache: JSONAPICache,
  schemas: [OrderSchema, InvoiceSchema],
  // One call registers every Millwork codec, shape and value Transformation.
  transformations: transformations(),
})

type Store = InstanceType<typeof Store>

export default Store
