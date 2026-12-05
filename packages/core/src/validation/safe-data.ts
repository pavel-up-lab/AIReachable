const BYTES_PER_KIBIBYTE = 1024
const MAX_DATA_BYTES = 64 * BYTES_PER_KIBIBYTE
const MAX_DATA_DEPTH = 32
const ROOT_DATA_DEPTH = 0
const FIRST_DATA_NODE = 0
const NEXT_DATA_DEPTH = 1

const ARRAY_INDEX_PATTERN = /^(0|[1-9]\d*)$/
const encoder = new TextEncoder()

export const forbidden = new Set(['__proto__', 'prototype', 'constructor'])

const hasOwn = (value: object, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key)

/** Copy only inert JSON-shaped data, refusing accessors, cycles, exotic prototypes and dangerous keys. */
export function safeData(
  value: unknown,
  seen = new Set<object>(),
  depth = ROOT_DATA_DEPTH,
  budget = { nodes: FIRST_DATA_NODE },
): unknown {
  const exceedsDepthLimit = depth > MAX_DATA_DEPTH
  if (exceedsDepthLimit) throw new Error('depth limit')

  const exceedsNodeLimit = ++budget.nodes > MAX_DATA_BYTES
  if (exceedsNodeLimit) throw new Error('payload limit')

  const isJsonPrimitive =
    value === null || typeof value === 'string' || typeof value === 'boolean'
  if (isJsonPrimitive) return value

  const isFiniteNumber = typeof value === 'number' && Number.isFinite(value)
  if (isFiniteNumber) return value

  const isNotObject = typeof value !== 'object'
  if (isNotObject) throw new Error('non-data value')

  const isCyclic = seen.has(value)
  if (isCyclic) throw new Error('cyclic data')

  const exceedsArrayLimit = Array.isArray(value) && value.length > MAX_DATA_BYTES
  if (exceedsArrayLimit) throw new Error('payload limit')

  const prototype = Object.getPrototypeOf(value)
  const hasUnexpectedPrototype = Array.isArray(value)
    ? prototype !== Array.prototype
    : prototype !== Object.prototype && prototype !== null

  if (hasUnexpectedPrototype) {
    throw new Error('non-plain data')
  }

  seen.add(value)

  const safeCopy: Record<string, unknown> | unknown[] = Array.isArray(value)
    ? []
    : Object.create(null)

  for (const key of Reflect.ownKeys(value)) {
    const isUnsafeKey = typeof key !== 'string' || forbidden.has(key)
    if (isUnsafeKey) throw new Error('unsafe key')

    const isArrayLength = Array.isArray(value) && key === 'length'
    if (isArrayLength) continue

    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    const isAccessor = !descriptor || !hasOwn(descriptor, 'value')
    if (isAccessor) throw new Error('accessor data')

    if (Array.isArray(safeCopy)) {
      const isInvalidArrayProperty =
        !ARRAY_INDEX_PATTERN.test(key) || Number(key) >= (value as unknown[]).length
      if (isInvalidArrayProperty) throw new Error('array property')

      safeCopy[Number(key)] = safeData(
        descriptor.value,
        seen,
        depth + NEXT_DATA_DEPTH,
        budget,
      )
    } else {
      safeCopy[key] = safeData(descriptor.value, seen, depth + NEXT_DATA_DEPTH, budget)
    }
  }

  const hasMissingArrayItems =
    Array.isArray(value) && Object.keys(value).length !== value.length
  if (hasMissingArrayItems) throw new Error('sparse array')

  seen.delete(value)

  const exceedsPayloadLimit =
    encoder.encode(JSON.stringify(safeCopy)).length > MAX_DATA_BYTES
  if (exceedsPayloadLimit) throw new Error('payload limit')

  return safeCopy
}

export function snapshot(value: unknown): string {
  return JSON.stringify(safeData(value))
}

export function publicStatus<T>(status: T): T {
  return JSON.parse(JSON.stringify(status)) as T
}
