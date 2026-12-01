// Stand-in for `@embroider/macros`. An Ember app's babel compiles these calls away; vitest
// has no such step. The config turns off every deprecation, every debug log and every Ember
// dependency, the same as an app with `compatWith` at the newest version.
const off = new Proxy({}, { get: () => false })

export const macroCondition = (condition: boolean) => condition
export const dependencySatisfies = () => false
// ember-source 6 asks this; the spikes run Ember in its production mode.
export const isDevelopingApp = () => false
export const importSync = (name: string) => {
  throw new Error(`importSync('${name}') has no stand-in in the vitest macros`)
}
export const getGlobalConfig = () => ({
  WarpDrive: {
    env: { DEBUG: false, TESTING: false, PRODUCTION: true },
    debug: off,
    activeLogging: off,
    deprecations: off,
    features: off,
    polyfillUUID: false,
  },
})
