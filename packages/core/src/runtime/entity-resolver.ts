export type EntityResolution<T> =
  | { status: 'resolved'; value: T }
  | { status: 'ambiguous'; candidates: readonly T[] }
  | { status: 'not_found' }
  | { status: 'stale' }

/**
 * Converts trusted host matches into an explicit resolution. The runtime never
 * selects an arbitrary candidate when more than one entity matches.
 */
export function resolveEntity<T>(
  candidates: readonly T[],
  revisions?: { expected: string; current: string },
): EntityResolution<T> {
  if (revisions && revisions.expected !== revisions.current) {
    return { status: 'stale' }
  }
  if (candidates.length === 0) return { status: 'not_found' }
  if (candidates.length > 1) return { status: 'ambiguous', candidates: [...candidates] }

  return { status: 'resolved', value: candidates[0]! }
}
