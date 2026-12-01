import { expect, test } from 'vitest'

import { Shape, Value, codecNamed, registerShapes, shapeNamed } from '../../src/index.js'

test('a second class with the same type throws, and names the replace option', () => {
  class First extends Shape {
    static override type = 'registry-clash'
  }
  class Second extends Value {
    static override type = 'registry-clash'
  }
  registerShapes(First)
  expect(() => registerShapes(Second)).toThrow(TypeError)
  expect(() => registerShapes(Second)).toThrow(/registry-clash.*\{ replace: true \}/)
  expect(shapeNamed('registry-clash')).toBe(First)
})

test('the same class can register again', () => {
  class Again extends Shape {
    static override type = 'registry-again'
  }
  registerShapes(Again)
  expect(() => registerShapes(Again, Again)).not.toThrow()
  expect(shapeNamed('registry-again')).toBe(Again)
})

test('{ replace: true } replaces the class, for hot reload', () => {
  class Old extends Shape {
    static override type = 'registry-reload'
  }
  class New extends Shape {
    static override type = 'registry-reload'
  }
  registerShapes(Old)
  registerShapes(New, { replace: true })
  expect(shapeNamed('registry-reload')).toBe(New)
})

test('codecNamed finds no codec for a name from Object.prototype', () => {
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    expect(codecNamed(name)).toBeUndefined()
  }
})
