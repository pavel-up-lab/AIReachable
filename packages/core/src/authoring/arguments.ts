import { forbidden, safeData } from '../validation/safe-data.js'

export type ArgumentField =
  | { type: 'string'; minLength?: number }
  | { type: 'boolean' }
  | { type: 'integer'; minimum?: number; maximum?: number }
  | { type: 'object'; properties: ArgumentShape }
  | { type: 'array'; items: ArgumentField; minItems?: number; maxItems?: number }
export type ArgumentShape = Record<string, ArgumentField>
type Value<F extends ArgumentField> = F extends { type: 'string' }
  ? string
  : F extends { type: 'boolean' }
    ? boolean
    : F extends { type: 'integer' }
      ? number
      : F extends { type: 'object'; properties: infer S extends ArgumentShape }
        ? ArgumentValues<S>
        : F extends { type: 'array'; items: infer I extends ArgumentField }
          ? Value<I>[]
          : never
export type ArgumentValues<S extends ArgumentShape> = { [K in keyof S]: Value<S[K]> }

const MAX_SHAPE_DEPTH = 16
const MAX_SHAPE_NODES = 1024
const FIELD_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]*$/
const FIELD_TYPES = ['string', 'boolean', 'integer', 'object', 'array']
type ShapeBudget = { nodes: number; active: Set<object> }
const hasOwn = (value: object, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key)

function record(value: unknown, path: string): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null)
  ) {
    throw new TypeError(`${path}: expected an object`)
  }
  return value as Record<string, unknown>
}

function visit(value: object, path: string, depth: number, budget: ShapeBudget): void {
  if (depth > MAX_SHAPE_DEPTH) throw new TypeError(`${path}: shape depth limit`)
  if (++budget.nodes > MAX_SHAPE_NODES) throw new TypeError(`${path}: shape size limit`)
  if (budget.active.has(value)) throw new TypeError(`${path}: cyclic argument shape`)
  budget.active.add(value)
}

function options(
  field: Record<string, unknown>,
  path: string,
  allowedOptions: string[],
): void {
  for (const key of Reflect.ownKeys(field)) {
    if (
      typeof key !== 'string' ||
      !allowedOptions.includes(key) ||
      !hasOwn(field, key) ||
      !hasOwn(Object.getOwnPropertyDescriptor(field, key) ?? {}, 'value')
    ) {
      throw new TypeError(`${path}.${String(key)}: unsupported option`)
    }
  }
}

function nonnegative(value: unknown, path: string): void {
  if (value !== undefined && (!Number.isSafeInteger(value) || (value as number) < 0)) {
    throw new TypeError(`${path}: expected a non-negative safe integer`)
  }
}

function integerSchema(
  field: Record<string, unknown>,
  path: string,
): Record<string, unknown> {
  options(field, path, ['type', 'minimum', 'maximum'])
  for (const bound of ['minimum', 'maximum'] as const) {
    if (field[bound] !== undefined && !Number.isSafeInteger(field[bound])) {
      throw new TypeError(`${path}.${bound}: expected a safe integer`)
    }
  }
  if (
    field.minimum !== undefined &&
    field.maximum !== undefined &&
    (field.minimum as number) > (field.maximum as number)
  ) {
    throw new TypeError(`${path}.minimum: cannot exceed maximum`)
  }
  return {
    type: 'integer',
    ...(field.minimum === undefined ? {} : { minimum: field.minimum }),
    ...(field.maximum === undefined ? {} : { maximum: field.maximum }),
  }
}

function arraySchema(
  field: Record<string, unknown>,
  path: string,
  depth: number,
  budget: ShapeBudget,
): Record<string, unknown> {
  options(field, path, ['type', 'items', 'minItems', 'maxItems'])
  if (!hasOwn(field, 'items')) throw new TypeError(`${path}.items: required`)
  nonnegative(field.minItems, `${path}.minItems`)
  nonnegative(field.maxItems, `${path}.maxItems`)
  if (
    field.minItems !== undefined &&
    field.maxItems !== undefined &&
    (field.minItems as number) > (field.maxItems as number)
  ) {
    throw new TypeError(`${path}.minItems: cannot exceed maxItems`)
  }
  return {
    type: 'array',
    items: fieldSchema(field.items, `${path}.items`, depth + 1, budget),
    ...(field.minItems === undefined ? {} : { minItems: field.minItems }),
    ...(field.maxItems === undefined ? {} : { maxItems: field.maxItems }),
  }
}

function fieldSchema(
  input: unknown,
  path: string,
  depth: number,
  budget: ShapeBudget,
): Record<string, unknown> {
  const field = record(input, path)
  visit(field, path, depth, budget)
  try {
    const type = field.type
    if (!FIELD_TYPES.includes(type as string)) {
      throw new TypeError(
        `${path}.type: expected string, boolean, integer, object or array`,
      )
    }
    if (type === 'string') {
      options(field, path, ['type', 'minLength'])
      nonnegative(field.minLength, `${path}.minLength`)
      return {
        type,
        ...(field.minLength === undefined ? {} : { minLength: field.minLength }),
      }
    }
    if (type === 'boolean') {
      options(field, path, ['type'])
      return { type }
    }
    if (type === 'integer') return integerSchema(field, path)
    if (type === 'object') {
      options(field, path, ['type', 'properties'])
      if (!hasOwn(field, 'properties'))
        throw new TypeError(`${path}.properties: required`)
      return objectSchema(field.properties, `${path}.properties`, depth + 1, budget)
    }
    return arraySchema(field, path, depth, budget)
  } finally {
    budget.active.delete(field)
  }
}

function objectSchema(
  input: unknown,
  path: string,
  depth: number,
  budget: ShapeBudget,
): Record<string, unknown> {
  const shape = record(input, path)
  visit(shape, path, depth, budget)
  try {
    const fieldNames = Reflect.ownKeys(shape)
    if (!fieldNames.length)
      throw new TypeError(`${path}: at least one field is required`)
    const properties: Record<string, unknown> = Object.create(null)
    for (const name of fieldNames) {
      if (
        typeof name !== 'string' ||
        !FIELD_NAME_PATTERN.test(name) ||
        forbidden.has(name)
      )
        throw new TypeError(`${path}.${String(name)}: invalid field name`)
      const descriptor = Object.getOwnPropertyDescriptor(shape, name)
      if (!descriptor || !hasOwn(descriptor, 'value'))
        throw new TypeError(`${path}.${name}: expected a data field`)
      properties[name] = fieldSchema(
        descriptor.value,
        `${path}.${name}`,
        depth + 1,
        budget,
      )
    }
    return {
      type: 'object',
      additionalProperties: false,
      required: fieldNames,
      properties,
    }
  } finally {
    budget.active.delete(shape)
  }
}

function validObject(value: unknown, definition: Record<string, unknown>): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const requiredNames = definition.required as string[]
  const properties = definition.properties as Record<string, Record<string, unknown>>
  return (
    Object.keys(value).length === requiredNames.length &&
    requiredNames.every(
      (name) =>
        hasOwn(value, name) &&
        validate((value as Record<string, unknown>)[name], properties[name]!),
    )
  )
}

function validate(value: unknown, definition: Record<string, unknown>): boolean {
  switch (definition.type) {
    case 'string':
      return (
        typeof value === 'string' &&
        (definition.minLength === undefined ||
          value.length >= (definition.minLength as number))
      )
    case 'boolean':
      return typeof value === 'boolean'
    case 'integer':
      return (
        typeof value === 'number' &&
        Number.isSafeInteger(value) &&
        (definition.minimum === undefined || value >= (definition.minimum as number)) &&
        (definition.maximum === undefined || value <= (definition.maximum as number))
      )
    case 'array':
      return (
        Array.isArray(value) &&
        (definition.minItems === undefined ||
          value.length >= (definition.minItems as number)) &&
        (definition.maxItems === undefined ||
          value.length <= (definition.maxItems as number)) &&
        value.every((item) =>
          validate(item, definition.items as Record<string, unknown>),
        )
      )
    case 'object':
      return validObject(value, definition)
    default:
      return false
  }
}

function freezeSchema(value: unknown): void {
  if (!value || typeof value !== 'object') return
  for (const child of Object.values(value)) freezeSchema(child)
  Object.freeze(value)
}

/** Strict JSON objects with required fields, nested objects and homogeneous arrays. */
export function defineArguments<const S extends ArgumentShape>(shape: S) {
  const parameters = objectSchema(shape, 'args', 0, { nodes: 0, active: new Set() })
  freezeSchema(parameters)
  const schema = {
    parse(input: unknown): ArgumentValues<S> {
      const value = safeData(input)
      if (!validate(value, parameters)) throw new Error('invalid arguments')
      return value as ArgumentValues<S>
    },
  }
  return { schema, parameters }
}
