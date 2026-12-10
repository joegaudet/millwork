---
'@millwork-ts/codegen': minor
---

Read JSON Schema files (2020-12 and draft-07) with the new source kind `json-schema`. With no `source.kind`, codegen reads the file and decides by its keys: `openapi`, `__schema` or `$schema`. Each entry of `$defs` or `definitions` becomes a named type, and the root schema becomes a type with the name from `x-millwork-name`, `title` or the file name. A `oneOf` or `anyOf` of named schemas with a required `const` property becomes a union. An object is an entity only with `x-millwork: entity` or `classify` in the config. A JSON Schema gives no requests, no normalizers and no API harnesses: the mocks file has the factories only. For each contract, a field reads the first item of `examples` when it has no `example`.
