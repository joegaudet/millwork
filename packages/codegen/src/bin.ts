#!/usr/bin/env node
// The `millwork-codegen` command.
import { run } from './cli.js'

const args = process.argv.slice(2)
run(args, {
  cwd: process.cwd(),
  stdout: line => console.log(line),
  stderr: line => console.error(line),
}).then(code => {
  if (!args.includes('--watch')) process.exitCode = code
})
