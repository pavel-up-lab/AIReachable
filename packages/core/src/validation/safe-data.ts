const MAX_BYTES = 64 * 1024
const MAX_DEPTH = 32
const encoder = new TextEncoder()
export const forbidden = new Set(['__proto__', 'prototype', 'constructor'])
const own = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key)

/** Copy only inert JSON-shaped data, refusing accessors, cycles, exotic prototypes and dangerous keys. */
export function safeData(value: unknown, seen = new Set<object>(), depth = 0, budget = { nodes: 0 }): unknown {
  if (depth > MAX_DEPTH) throw new Error('depth limit')
  if (++budget.nodes > MAX_BYTES) throw new Error('payload limit')
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'object') throw new Error('non-data value')
  if (seen.has(value)) throw new Error('cyclic data')
  if (Array.isArray(value) && value.length > MAX_BYTES) throw new Error('payload limit')
  const proto = Object.getPrototypeOf(value)
  if (Array.isArray(value) ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) {
    throw new Error('non-plain data')
  }
  seen.add(value)
  const copy: Record<string, unknown> | unknown[] = Array.isArray(value) ? [] : Object.create(null)
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || forbidden.has(key)) throw new Error('unsafe key')
    if (Array.isArray(value) && key === 'length') continue
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !own(descriptor, 'value')) throw new Error('accessor data')
    if (Array.isArray(copy)) {
      if (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= (value as unknown[]).length) throw new Error('array property')
      copy[Number(key)] = safeData(descriptor.value, seen, depth + 1, budget)
    } else {
      copy[key] = safeData(descriptor.value, seen, depth + 1, budget)
    }
  }
  if (Array.isArray(value) && Object.keys(value).length !== value.length) throw new Error('sparse array')
  seen.delete(value)
  if (encoder.encode(JSON.stringify(copy)).length > MAX_BYTES) throw new Error('payload limit')
  return copy
}

export function snapshot(value: unknown): string {
  return JSON.stringify(safeData(value))
}

export function publicStatus<T>(status: T): T {
  return JSON.parse(JSON.stringify(status)) as T
}
