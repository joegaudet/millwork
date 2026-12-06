// Starts the example app of python/millwork-fastapi with uvicorn, on a free port and a new
// SQLite file. It needs uv on the PATH; uv installs the Python packages on the first run.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const project = fileURLToPath(new URL('../../../../python/millwork-fastapi', import.meta.url))

export type ExampleApp = {
  /** The origin of the app, with no slash at the end. */
  url: string
  stop(): Promise<void>
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

export async function startExampleApp(timeout = 170_000): Promise<ExampleApp> {
  const folder = mkdtempSync(join(tmpdir(), 'millwork-fastapi-'))
  const port = await freePort()
  const url = `http://127.0.0.1:${port}`
  // `--frozen` uses uv.lock as it is: the CI lanes that change the lock get their own versions.
  const args = ['run', '--frozen', 'uvicorn', 'example.main:app', '--host', '127.0.0.1']
  const child = spawn('uv', [...args, '--port', String(port)], {
    cwd: project,
    env: {
      ...process.env,
      MILLWORK_EXAMPLE_DATABASE_URL: `sqlite+aiosqlite:///${join(folder, 'example.db')}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  let failure: Error | undefined
  child.stdout.on('data', chunk => (output += String(chunk)))
  child.stderr.on('data', chunk => (output += String(chunk)))
  child.on('error', error => (failure = error))
  const exited = new Promise<void>(resolve => child.on('close', () => resolve()))

  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM')
      await exited
    }
    rmSync(folder, { recursive: true, force: true })
  }

  const deadline = Date.now() + timeout
  for (;;) {
    if (failure) {
      await stop()
      throw new Error(`Cannot start uv (is it on the PATH?): ${failure.message}`)
    }
    if (child.exitCode !== null) {
      await stop()
      throw new Error(`The example app stopped with code ${child.exitCode}:\n${output}`)
    }
    try {
      if ((await fetch(`${url}/openapi.json`)).ok) return { url, stop }
    } catch {
      // Not listening yet.
    }
    if (Date.now() > deadline) {
      await stop()
      throw new Error(`The example app did not start in ${timeout} ms:\n${output}`)
    }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
}
