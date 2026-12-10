---
'@millwork-ts/codegen': minor
---

A JSON Schema can be in many files. The reader loads each file that a relative `$ref` names (for example `./address.schema.json#/$defs/Address`) through the `read` option, one time for each file. A type from another file gets a source with that file name. A `$ref` that is a URL, or that resolves out of the folder of the source file, stops the run. Two files that give the same type name stop the run with the two pointers; `x-millwork-name` on a definition gives its type name. The reader writes one warning for each schema with `if`, `then`, `else`, `patternProperties`, `prefixItems` or `$dynamicRef`, and continues. `--watch` watches each file of the file graph. The new `sourceFiles` function gives these files, and `CliIo` gets an optional `signal` that stops `--watch`.
