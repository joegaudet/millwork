---
'@millwork-ts/codegen': patch
---

Move the schema code of the OpenAPI reader to a shared schema walker (`read/schema.ts`). The OpenAPI output does not change. A local `$ref` to a part of a named schema, for example `#/components/schemas/A/properties/b`, now resolves. Before, codegen stopped with "$ref not found".
