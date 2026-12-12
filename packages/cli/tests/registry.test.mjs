// The registry of this repo: copy.config.json gives each codec package of Millwork, and a copy
// of each one has every file that it imports. The copies use @millwork-ts/core from npm.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRegistry } from '../lib/build-registry.mjs'
import { run } from '../lib/copy.mjs'

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(pkg, '../..')
const outDir = mkdtempSync(join(tmpdir(), 'millwork-registry-'))
const manifest = buildRegistry({ configFile: join(pkg, 'copy.config.json'), outDir })
const read = path => readFileSync(join(root, path), 'utf8')

/** Each item: a codec package, or one entry of a codec package. */
const ITEMS = {
  color: '@millwork-ts/color',
  cron: '@millwork-ts/cron',
  'date-fns': '@millwork-ts/date-fns',
  'date-fns-tz': '@millwork-ts/date-fns',
  dayjs: '@millwork-ts/dayjs',
  decimal: '@millwork-ts/decimal',
  dinero: '@millwork-ts/dinero',
  geo: '@millwork-ts/geo',
  'geo-geohash': '@millwork-ts/geo',
  'geo-wkt': '@millwork-ts/geo',
  ip: '@millwork-ts/ip',
  luxon: '@millwork-ts/luxon',
  phone: '@millwork-ts/phone',
  quantity: '@millwork-ts/quantity',
  rrule: '@millwork-ts/rrule',
  semver: '@millwork-ts/semver',
  temporal: '@millwork-ts/temporal',
}

test('the registry has the codec packages, and only them', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(manifest.items).map(([name, item]) => [name, item.package])),
    ITEMS,
  )
  assert.equal(manifest.command, 'millwork')
  assert.equal(manifest.config, 'millwork.json')
  assert.equal(manifest.path, 'app/millwork')
  assert.equal(manifest.noun, 'codec')
  assert.equal(
    manifest.version,
    JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).version,
  )
})

test('each file of each item is in the registry', () => {
  for (const [name, item] of Object.entries(manifest.items)) {
    for (const file of item.files)
      assert.ok(existsSync(join(outDir, 'files', file)), `${name}: ${file}`)
    for (const other of item.registryDependencies)
      assert.ok(manifest.items[other], `${name}: ${other}`)
    for (const dependency of item.dependencies) {
      assert.ok(manifest.dependencies[dependency], `${name}: ${dependency}`)
    }
  }
})

/** The npm packages of an item and of the items that it imports. */
const npmPackages = name => [
  ...manifest.items[name].dependencies,
  ...manifest.items[name].registryDependencies.flatMap(npmPackages),
]

test('a copy uses @millwork-ts/core from npm, at the version of this release', () => {
  for (const [name, item] of Object.entries(manifest.items)) {
    assert.ok(npmPackages(name).includes('@millwork-ts/core'), name)
    // The files of a copy stay in the folder of its package: no copy of core comes with it.
    const folder = item.package.slice('@millwork-ts/'.length)
    for (const file of item.files) assert.ok(file.startsWith(`${folder}/`), `${name}: ${file}`)
  }
  assert.equal(manifest.dependencies['@millwork-ts/core'], `^${manifest.version}`)
})

test('an entry of a package installs only the peer library that it imports', () => {
  assert.deepEqual(manifest.items['geo-wkt'].dependencies, ['@millwork-ts/core', 'betterknown'])
  assert.deepEqual(manifest.items['geo-geohash'].dependencies, ['@millwork-ts/core', 'ngeohash'])
  assert.deepEqual(manifest.items.geo.registryDependencies, ['geo-geohash', 'geo-wkt'])
  assert.deepEqual(manifest.items.geo.files, ['geo/index.ts'])
  assert.deepEqual(manifest.items['date-fns'].dependencies, ['@millwork-ts/core', 'date-fns'])
  assert.deepEqual(manifest.items['date-fns-tz'].registryDependencies, ['date-fns'])
  assert.ok(manifest.items['date-fns-tz'].dependencies.includes('@date-fns/tz'))
  // decimalCodec(lib) takes the library as an argument, and the polyfill is a global.
  assert.deepEqual(manifest.items.decimal.dependencies, ['@millwork-ts/core'])
  assert.deepEqual(manifest.items.temporal.dependencies, ['@millwork-ts/core'])
})

test('add luxon copies the luxon codecs into app/millwork', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'millwork-app-'))
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'my-app' }))
  const installs = []
  let out = ''
  const code = await run(['add', 'luxon'], {
    cwd,
    registryDir: outDir,
    isTTY: false,
    stdout: text => (out += text),
    stderr: () => {},
    install: (pm, specs) => installs.push({ pm, specs }),
  })
  assert.equal(code, 0)
  assert.equal(
    readFileSync(join(cwd, 'app/millwork/luxon/index.ts'), 'utf8'),
    read('packages/luxon/src/index.ts'),
  )
  assert.ok(existsSync(join(cwd, 'millwork.json')))
  assert.equal(installs[0].pm, 'npm')
  assert.deepEqual(installs[0].specs, [`@millwork-ts/core@^${manifest.version}`, 'luxon@^3.0.0'])
  assert.match(out, /registerCodecs/)
})

test('add quantity copies the declaration of js-quantities, which has no types of its own', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'millwork-app-'))
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'my-app' }))
  const code = await run(['add', 'quantity'], {
    cwd,
    registryDir: outDir,
    isTTY: false,
    stdout: () => {},
    stderr: () => {},
    install: () => {},
  })
  assert.equal(code, 0)
  assert.ok(manifest.items.quantity.files.includes('quantity/js-quantities.d.ts'))
  assert.equal(
    readFileSync(join(cwd, 'app/millwork/quantity/js-quantities.d.ts'), 'utf8'),
    read('packages/quantity/src/js-quantities.d.ts'),
  )
})

/** The names in each `npx @millwork-ts/cli add …` command of a text. */
const copyCommands = text =>
  [...text.matchAll(/npx @millwork-ts\/cli(?:@\S+)? add ([^\n`<#]+)/g)].map(match =>
    // Flags, file names (`--diff index.ts`), placeholders (`[codecs...]`) and comments are not
    // names.
    match[1].split(/\s+/).filter(arg => /^[a-z][a-z-]*$/.test(arg)),
  )

/** The pages that show a copy command: the site, the READMEs and llms.txt. */
const pages = () => [
  'README.md',
  'docs/site/index.html',
  'docs/site/guide/index.html',
  'docs/site/llms.txt',
  ...readdirSync(join(root, 'packages')).map(name => `packages/${name}/README.md`),
]

test('each copy command in the docs names codecs that the CLI has', () => {
  let commands = 0
  for (const page of pages()) {
    if (!existsSync(join(root, page))) continue
    for (const names of copyCommands(read(page))) {
      commands++
      for (const name of names) assert.ok(manifest.items[name], `${page}: ${name}`)
    }
  }
  assert.ok(commands > 0, 'the docs show the copy command')
})

test('the README of each codec package has the copy command of its items', () => {
  for (const [name, item] of Object.entries(manifest.items)) {
    const readme = `packages/${item.package.slice('@millwork-ts/'.length)}/README.md`
    const named = copyCommands(read(readme)).flat()
    assert.ok(named.includes(name), `${readme} has no "npx @millwork-ts/cli add ${name}"`)
  }
})
