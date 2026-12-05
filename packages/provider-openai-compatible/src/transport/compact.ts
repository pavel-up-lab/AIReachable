import type { PlanRequest } from '../config/index.js'

const MAX_COMPACT_STEPS = 16
const MAX_EXPANDED_PLAN_BYTES = 64 * 1024
const COMPACT_STEP_LENGTH = 2
const COMPACT_STEP_OWN_KEY_COUNT = 3 // Two entries plus the array's own "length".
const PLAN_FIELD_COUNT = 1
const hasOwn = (value: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(value, key)
const invalidCompactPlan = () =>
  new Error('Planner endpoint returned invalid compact plan')

function isCompactStep(step: unknown): step is [number, unknown] {
  return (
    Array.isArray(step) &&
    step.length === COMPACT_STEP_LENGTH &&
    Reflect.ownKeys(step).length === COMPACT_STEP_OWN_KEY_COUNT &&
    hasOwn(step, '0') &&
    hasOwn(step, '1')
  )
}

function isPlainArguments(args: unknown): args is Record<string, unknown> {
  return (
    args !== null &&
    typeof args === 'object' &&
    !Array.isArray(args) &&
    Object.getPrototypeOf(args) === Object.prototype
  )
}

/** Reconstruct the core's canonical shape using only the catalog sent in this request. */
export function expandCompactPlan(
  compactPlan: unknown,
  capabilities: PlanRequest['capabilities'],
): unknown {
  if (
    !compactPlan ||
    typeof compactPlan !== 'object' ||
    Array.isArray(compactPlan) ||
    Object.getPrototypeOf(compactPlan) !== Object.prototype ||
    Reflect.ownKeys(compactPlan).length !== PLAN_FIELD_COUNT ||
    !hasOwn(compactPlan, 'steps')
  )
    throw invalidCompactPlan()
  const compactSteps = (compactPlan as { steps: unknown }).steps
  if (!Array.isArray(compactSteps) || compactSteps.length > MAX_COMPACT_STEPS)
    throw invalidCompactPlan()
  const expandedSteps = compactSteps.map((step) => {
    if (!isCompactStep(step)) throw invalidCompactPlan()
    const [capabilityIndex, args] = step
    if (
      !Number.isSafeInteger(capabilityIndex) ||
      capabilityIndex < 0 ||
      capabilityIndex >= capabilities.length ||
      !hasOwn(capabilities, String(capabilityIndex)) ||
      !capabilities[capabilityIndex] ||
      typeof capabilities[capabilityIndex].name !== 'string' ||
      !isPlainArguments(args)
    )
      throw invalidCompactPlan()
    return { capability: capabilities[capabilityIndex].name, args }
  })
  let encodedPlan: string
  try {
    encodedPlan = JSON.stringify({ steps: expandedSteps })
  } catch {
    throw invalidCompactPlan()
  }
  if (new TextEncoder().encode(encodedPlan).byteLength > MAX_EXPANDED_PLAN_BYTES)
    throw invalidCompactPlan()
  return { steps: expandedSteps }
}
