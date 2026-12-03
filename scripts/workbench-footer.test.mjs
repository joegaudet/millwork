// Checks that the Workbench footer of each site page is current. The footer comes from the kit
// in scripts/workbench-footer/ and the settings in workbench-footer.json. To fix a failure, run
// `node scripts/workbench-footer/footer.mjs`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { check } from './workbench-footer/footer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

test('the Workbench footer of each site page is current', () => {
  assert.deepEqual(check(root), [])
})
