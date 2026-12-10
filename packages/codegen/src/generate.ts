// One codegen run: read, classify, emit, format.
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import is from '@sindresorhus/is'

import { classify } from './classify.js'
import { ALL_TARGETS, type Config } from './config.js'
import { FILES, type Context } from './emit/context.js'
import { emitValidators } from './emit/formwright.js'
import { emitStructures } from './emit/millwork.js'
import { emitEnums } from './emit/real-enums.js'
import { emitRegister } from './emit/register.js'
import { emitSchemas } from './emit/warp-drive.js'
import { emitWire } from './emit/wire.js'
import { ContractError, type Contract, type SourceKind } from './ir.js'
import { readOpenApi } from './read/openapi.js'
import { parseDocument } from './read/schema.js'

/** The options of `generate` and `readContract`. */
export interface GenerateOptions {
  /** Reads the contract file. The default reads it from `cwd`. */
  read?: (path: string) => string | Promise<string>
  /** The directory of the config. The default is `process.cwd()`. */
  cwd?: string
  /** Gets each warning. The default prints it with `console.warn`. */
  warn?: (message: string) => void
  /** Formats each file. The default uses Prettier when the app has it. */
  format?: (text: string, path: string) => string | Promise<string>
}

/** The kind of a document from its keys, or `undefined`. */
function kindOfContent(text: string, file: string): SourceKind | undefined {
  let document: Record<string, unknown>
  try {
    document = parseDocument(text, file)
  } catch {
    return undefined
  }
  if ('openapi' in document) return 'openapi'
  const data = document['data']
  if ('__schema' in document || (is.plainObject(data) && '__schema' in data)) return 'graphql'
  if (['$schema', '$defs', 'definitions', 'properties'].some(key => key in document)) {
    return 'json-schema'
  }
  return undefined
}

/**
 * The kind of a source. An explicit `source.kind` always wins. Else the keys of `text` decide:
 * `openapi`, `__schema` (GraphQL introspection), or `$schema`, `$defs`, `definitions` or
 * `properties` (JSON Schema). Else the file name.
 */
export function sourceKind(config: Config, text?: string): SourceKind {
  if (config.source.kind) return config.source.kind
  if (/\.(graphql|gql)$/.test(config.source.path)) return 'graphql'
  const byContent = is.undefined(text) ? undefined : kindOfContent(text, config.source.path)
  if (byContent) return byContent
  if (/\.json$/.test(config.source.path) && /introspection|schema/.test(config.source.path)) {
    return 'graphql'
  }
  return 'openapi'
}

/** The `read` option, or a reader of files from `cwd`. */
function readerOf(options: GenerateOptions): (path: string) => string | Promise<string> {
  const cwd = options.cwd ?? process.cwd()
  return options.read ?? ((path: string) => readFile(resolve(cwd, path), 'utf8'))
}

/** The `warn` option, or a writer to `console.warn`. */
function warnerOf(options: GenerateOptions): (message: string) => void {
  return options.warn ?? (message => console.warn(`millwork-codegen: ${message}`))
}

/**
 * The path of each source file of a config, from the config directory: the contract, and for a
 * JSON Schema each file that a relative `$ref` names. `--watch` watches each one.
 */
export async function sourceFiles(
  config: Config,
  options: GenerateOptions = {},
): Promise<string[]> {
  const read = readerOf(options)
  const text = await read(config.source.path)
  if (sourceKind(config, text) !== 'json-schema') return [config.source.path]
  const { loadJsonSchemaGraph } = await import('./read/json-schema.js')
  const file = config.source.path.split('/').pop() ?? config.source.path
  const graph = await loadJsonSchemaGraph(text, file, { read, path: config.source.path })
  return graph.readPaths()
}

/** Reads and classifies the contract of a config. */
export async function readContract(
  config: Config,
  options: GenerateOptions = {},
): Promise<Contract> {
  const read = readerOf(options)
  const text = await read(config.source.path)
  const kind = sourceKind(config, text)
  const file = config.source.path.split('/').pop() ?? config.source.path
  let contract: Contract
  if (kind === 'graphql') {
    const { readGraphql } = await import('./read/graphql.js')
    contract = readGraphql(text, file, config)
  } else if (kind === 'json-schema') {
    const { readJsonSchema } = await import('./read/json-schema.js')
    contract = await readJsonSchema(text, file, {
      read,
      path: config.source.path,
      warn: warnerOf(options),
    })
  } else {
    const { applyJsonApi } = await import('./read/jsonapi.js')
    contract = applyJsonApi(readOpenApi(text, file), kind === 'jsonapi')
  }
  return classify(contract, config)
}

async function prettierFormat(text: string, path: string): Promise<string> {
  try {
    const prettier = await import('prettier')
    const options = (await prettier.resolveConfig(path)) ?? {}
    return await prettier.format(text, { ...options, filepath: path })
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_MODULE_NOT_FOUND') return text
    throw error
  }
}

/** Runs codegen. It gives each output file by its path in the `out` directory. */
export async function generate(
  config: Config,
  options: GenerateOptions = {},
): Promise<Map<string, string>> {
  const contract = await readContract(config, options)
  const ctx: Context = {
    contract,
    config,
    warn: warnerOf(options),
  }
  const targets = new Set(config.targets ?? ALL_TARGETS)
  const out = new Map<FileKey, string | undefined>()
  if (targets.has('real-enums')) out.set('enums', emitEnums(ctx))
  if (targets.has('millwork')) out.set('structures', emitStructures(ctx))
  if (targets.has('warp-drive')) out.set('schemas', emitSchemas(ctx))
  if (targets.has('formwright')) out.set('validators', emitValidators(ctx))
  if (targets.has('harnessed') || targets.has('warp-drive')) out.set('wire', emitWire(ctx))
  if (targets.has('harnessed')) {
    const { emitMocks } = await import('./emit/harnessed.js')
    out.set('mocks', emitMocks(ctx))
  }
  if (targets.has('warp-drive')) {
    const { emitNormalizers, emitRequests } = await import('./emit/normalizers.js')
    // A JSON:API contract needs no normalizers, and a JSON Schema has no operations (FR-6).
    if (contract.kind !== 'jsonapi' && contract.kind !== 'json-schema') {
      out.set('normalizers', emitNormalizers(ctx))
    }
    out.set('requests', emitRequests(ctx))
  }
  const present = new Set([...out].filter(([, text]) => text !== undefined).map(([k]) => k))
  out.set('register', emitRegister(ctx, present))
  const files = new Map<string, string>()
  const outDir = resolve(options.cwd ?? process.cwd(), config.out ?? 'app/generated')
  const format = options.format ?? prettierFormat
  const index: string[] = []
  for (const [name, text] of out) {
    if (text === undefined) continue
    const path = `${FILES[name]}.ts`
    files.set(path, await format(text, resolve(outDir, path)))
    index.push(`export * from './${FILES[name]}.js'`)
  }
  files.set('index.ts', await format(`${index.join('\n')}\n`, resolve(outDir, 'index.ts')))
  if (files.size === 1) throw new ContractError('the contract gives no output')
  return files
}

type FileKey = keyof typeof FILES
