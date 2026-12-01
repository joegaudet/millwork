// vitest maps `@ember/application` to ember-source (see vitest.config.ts). The tools tsconfig
// does not load the ember-source types, so this declares the one function the spikes use.
declare module '@ember/application' {
  export function setOwner(object: object, owner: object): void
}
