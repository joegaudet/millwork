// A real WarpDrive store with no Ember app, for the round-trip tests.
import { useRecommendedStore } from '@warp-drive/core'
import type { StoreSetupOptions } from '@warp-drive/core'
import { setupSignals } from '@warp-drive/core/configure'
import { JSONAPICache } from '@warp-drive/json-api'

// A framework gives the signal hooks. WarpDrive permits no-op hooks.
setupSignals(() => ({
  createSignal: () => ({}),
  consumeSignal: () => {},
  notifySignal: () => {},
  createMemo: (_object, _key, fn) => fn,
  willSyncFlushWatchers: () => false,
}))

/** A Polaris-mode store with the JSON:API cache. */
export function polarisStore(options: Omit<StoreSetupOptions<JSONAPICache>, 'cache'>) {
  const Store = useRecommendedStore({ cache: JSONAPICache, ...options })
  return new Store()
}
