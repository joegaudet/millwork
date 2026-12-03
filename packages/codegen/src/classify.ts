// The classifier (ADR 0015): entity, shape or value for each object, then the relations.
import type { Config } from './config.js'
import { objectsOf, type Contract, type ObjectType, type TypeRef } from './ir.js'

/** The object names that an operation gives at the top level of a response. */
function returned(contract: Contract): Set<string> {
  const names = new Set<string>()
  const add = (type: TypeRef | undefined): void => {
    if (!type) return
    if (type.kind === 'ref') {
      const target = contract.types.get(type.name)
      if (target?.kind === 'union') Object.values(target.members).forEach(name => names.add(name))
      names.add(type.name)
    }
    if (type.kind === 'array') add(type.of)
  }
  for (const op of contract.operations) add(op.response)
  return names
}

function decide(
  object: ObjectType,
  config: Pick<Config, 'classify'>,
  top: Set<string>,
): Pick<ObjectType, 'classified' | 'rule'> {
  const marked = config.classify?.[object.name]
  if (marked) return { classified: marked, rule: 'mark: config' }
  if (object.hints.mark) return { classified: object.hints.mark, rule: 'mark: contract' }
  if (object.hints.entity === 'jsonapi')
    return { classified: 'entity', rule: 'entity: JSON:API resource' }
  if (object.hints.entity === 'graphql') return { classified: 'entity', rule: 'entity: GraphQL ID' }
  if (object.fields.some(f => f.name === 'id') && top.has(object.name)) {
    return { classified: 'entity', rule: 'entity: response id' }
  }
  if (object.fields.length > 0 && object.fields.every(f => f.readOnly)) {
    return { classified: 'value', rule: 'value: all readOnly' }
  }
  return { classified: 'shape', rule: 'shape: default' }
}

/** The entity name of a field type (`Customer` or `[Customer]`), or `undefined`. */
export function entityTarget(contract: Contract, type: TypeRef): string | undefined {
  const inner = type.kind === 'array' ? type.of : type
  if (inner.kind !== 'ref') return undefined
  const target = contract.types.get(inner.name)
  return target?.kind === 'object' && target.classified === 'entity' ? target.name : undefined
}

/** Classifies each object and links the relations between entities. It changes `contract`. */
export function classify(contract: Contract, config: Pick<Config, 'classify'> = {}): Contract {
  const top = returned(contract)
  for (const object of objectsOf(contract)) Object.assign(object, decide(object, config, top))
  const entities = objectsOf(contract).filter(o => o.classified === 'entity')
  for (const entity of entities) {
    for (const field of entity.fields) {
      const target = field.relation?.target ?? entityTarget(contract, field.type)
      if (!target) continue
      field.relation = {
        kind: field.type.kind === 'array' ? 'hasMany' : 'belongsTo',
        target,
        inverse: null,
      }
    }
  }
  // An inverse is set only when exactly one field on each side links the pair.
  for (const entity of entities) {
    for (const field of entity.fields) {
      if (!field.relation) continue
      const target = contract.types.get(field.relation.target) as ObjectType
      const back = target.fields.filter(f => f.relation?.target === entity.name)
      const forward = entity.fields.filter(f => f.relation?.target === target.name)
      if (back.length === 1 && forward.length === 1 && target !== entity) {
        field.relation.inverse = back[0]!.name
      }
    }
  }
  return contract
}
