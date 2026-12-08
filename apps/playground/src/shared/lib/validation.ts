export function record(input: unknown, keys: string[]): Record<string, unknown> {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    (Object.getPrototypeOf(input) !== Object.prototype &&
      Object.getPrototypeOf(input) !== null) ||
    Object.keys(input).length !== keys.length ||
    keys.some((key) => !Object.prototype.hasOwnProperty.call(input, key))
  ) {
    throw new Error('Expected exactly: ' + keys.join(', '))
  }
  return input as Record<string, unknown>
}

export function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 120)
    throw new Error('Invalid text')
  return value.trim()
}
