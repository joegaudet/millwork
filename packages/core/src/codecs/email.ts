import { defineStringCodec, fail } from '../internal.js'

const EMAIL = /^([^\s@]+)@((?:[^\s@.]+\.)*[^\s@.]+)$/

/** The `email` codec. It checks the form and lower-cases the domain. The local part keeps its case. */
export const email = defineStringCodec('email', raw => {
  const [, local, domain] = EMAIL.exec(raw.trim()) ?? fail(`email: not an address`)
  return `${local}@${(domain as string).toLowerCase()}`
})
