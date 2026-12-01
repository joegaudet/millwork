import type { SingleResourceDocument } from '@warp-drive/core/types/spec/json-api-raw'

// What a JSON:API server would send. The cache keeps this raw JSON; records read Money and
// Address objects.
export const ORDER: SingleResourceDocument<'order'> = {
  data: {
    type: 'order',
    id: '1',
    attributes: {
      customer: 'Ada Lovelace',
      total: { amount: '19.99', currency: 'USD' },
      shipTo: { city: 'Toronto', zip: 'M5V' },
      items: [
        { sku: 'a', qty: 1 },
        { sku: 'b', qty: 2 },
      ],
      payment: { $type: 'card', last4: '4242' },
    },
  },
}

export const INVOICE: SingleResourceDocument<'invoice'> = {
  data: {
    type: 'invoice',
    id: '1',
    attributes: {
      total: { amount: '5.00', currency: 'CAD' },
      billTo: { city: 'Montreal', zip: 'H2X' },
    },
  },
}
