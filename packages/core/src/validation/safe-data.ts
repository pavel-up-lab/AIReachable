const MAX_DATA_BYTES = 64 * 1024
const MAX_DATA_DEPTH = 32
const ARRAY_INDEX_PATTERN = /^(0|[1-9]\d*)$/
const encoder = new TextEncoder()
export const forbidden = new Set(['__proto__', 'prototype', 'constructor'])
const hasOwn = (value: object, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key)

/** Copy only inert JSON-shaped data, refusing accessors, cycles, exotic prototypes and dangerous keys. */
export function safeData(
  value: unknown,
  seen = new Set<object>(),
  depth = 0,
  budget = { nodes: 0 },
): unknown {
  if (depth > MAX_DATA_DEPTH) throw new Error('depth limit')
  if (++budget.nodes > MAX_DATA_BYTES) throw new Error('payload limit')
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'object') throw new Error('non-data value')
  if (seen.has(value)) throw new Error('cyclic data')
  if (Array.isArray(value) && value.length > MAX_DATA_BYTES)
    throw new Error('payload limit')
  const prototype = Object.getPrototypeOf(value)
  if (
    Array.isArray(value)
      ? prototype !== Array.prototype
      : prototype !== Object.prototype && prototype !== null
  ) {
    throw new Error('non-plain data')
  }
  seen.add(value)
  const safeCopy: Record<string, unknown> | unknown[] = Array.isArray(value)
    ? []
    : Object.create(null)
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || forbidden.has(key)) throw new Error('unsafe key')
    if (Array.isArray(value) && key === 'length') continue
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !hasOwn(descriptor, 'value')) throw new Error('accessor data')
    if (Array.isArray(safeCopy)) {
      if (!ARRAY_INDEX_PATTERN.test(key) || Number(key) >= (value as unknown[]).length)
        throw new Error('array property')
      safeCopy[Number(key)] = safeData(descriptor.value, seen, depth + 1, budget)
    } else {
      safeCopy[key] = safeData(descriptor.value, seen, depth + 1, budget)
    }
  }
  if (Array.isArray(value) && Object.keys(value).length !== value.length)
    throw new Error('sparse array')
  seen.delete(value)
  if (encoder.encode(JSON.stringify(safeCopy)).length > MAX_DATA_BYTES)
    throw new Error('payload limit')
  return safeCopy
}

export function snapshot(value: unknown): string {
  return JSON.stringify(safeData(value))
}

export function publicStatus<T>(status: T): T {
  return JSON.parse(JSON.stringify(status)) as T
}
