import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The text of a fixture file. */
export function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8')
}
