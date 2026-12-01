import { expect, test, vi } from 'vitest'

// A browser has no `Buffer`. The wkt entry must load and work without it.
test('the wkt entry loads and reads WKT with no global Buffer', async () => {
  const buffer = globalThis.Buffer
  Reflect.deleteProperty(globalThis, 'Buffer')
  try {
    vi.resetModules()
    const { wkt } = await import('../src/wkt.js')
    expect(wkt.hydrate('POINT(1 2)')).toEqual({ type: 'Point', coordinates: [1, 2] })
    expect(wkt.serialize({ type: 'Point', coordinates: [1, 2] })).toBe('POINT (1 2)')
  } finally {
    globalThis.Buffer = buffer
  }
})
