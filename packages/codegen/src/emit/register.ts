// The register module: one call that registers the codecs and the classes.
import { enumsOf } from '../ir.js'
import { local, type Context } from './context.js'
import { structuresOf } from './millwork.js'
import { Imports, module } from './source.js'
import { entitiesOf } from './warp-drive.js'

export function emitRegister(ctx: Context, files: ReadonlySet<string>): string {
  const imports = new Imports()
  imports.value('@millwork-ts/core', 'registerCodecs')
  const codecs: string[] = []
  if (ctx.config.dates) {
    imports.value(ctx.config.dates, 'codecs as dates')
    codecs.push('...dates')
  }
  if (enumsOf(ctx.contract).length > 0 && files.has('enums')) {
    imports.value(local('enums'), 'enumCodecs')
    codecs.push('...enumCodecs')
  }
  const lines = [
    '/**',
    ' * Registers the codecs and the shape and value classes of the contract. Call it once,',
    ' * before the first read.',
  ]
  const hasSchemas = files.has('schemas') && entitiesOf(ctx).length > 0
  if (hasSchemas) {
    lines.push(' * It gives the `schemas` and the `transformations` for the store config.')
    imports.value('@millwork-ts/warp-drive', 'transformations')
    imports.value(local('schemas'), 'schemas')
  }
  lines.push(' */')
  lines.push(`export function registerContract() {`)
  lines.push(`  registerCodecs({ ${codecs.join(', ')} })`)
  if (structuresOf(ctx).length > 0 && files.has('structures')) {
    imports.value('@millwork-ts/core', 'registerShapes')
    imports.value(local('structures'), 'structures')
    lines.push('  registerShapes(...structures)')
  }
  if (hasSchemas) lines.push('  return { schemas, transformations: transformations() }')
  lines.push('}')
  return module(ctx.contract.file, imports, [lines.join('\n')])
}
