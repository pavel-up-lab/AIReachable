import type { PlanRequest } from '../config/index.js'

const BYTES_PER_KIBIBYTE = 1024
const MAX_COMPACT_STEPS = 16
const MAX_EXPANDED_PLAN_BYTES = 64 * BYTES_PER_KIBIBYTE
const FIRST_CAPABILITY_INDEX = 0
const COMPACT_STEP_LENGTH = 2
const COMPACT_STEP_OWN_KEY_COUNT = 3 // Two entries plus the array's own "length".
const PLAN_FIELD_COUNT = 1
const PLAN_WITH_DESCRIPTION_FIELD_COUNT = 2
const MAX_DESCRIPTION_BYTES = 2048
const encoder = new TextEncoder()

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
  const isInvalidPlanShape =
    !compactPlan ||
    typeof compactPlan !== 'object' ||
    Array.isArray(compactPlan) ||
    Object.getPrototypeOf(compactPlan) !== Object.prototype ||
    !hasOwn(compactPlan, 'steps') ||
    (hasOwn(compactPlan, 'description')
      ? Reflect.ownKeys(compactPlan).length !== PLAN_WITH_DESCRIPTION_FIELD_COUNT
      : Reflect.ownKeys(compactPlan).length !== PLAN_FIELD_COUNT)

  if (isInvalidPlanShape) throw invalidCompactPlan()

  const hasDescription = hasOwn(compactPlan as object, 'description')
  const description = (compactPlan as { description?: unknown }).description
  const hasInvalidDescription =
    hasDescription &&
    (typeof description !== 'string' ||
      !description.trim() ||
      encoder.encode(description).length > MAX_DESCRIPTION_BYTES)

  if (hasInvalidDescription) throw invalidCompactPlan()

  const compactSteps = (compactPlan as { steps: unknown }).steps
  const hasInvalidStepList =
    !Array.isArray(compactSteps) || compactSteps.length > MAX_COMPACT_STEPS

  if (hasInvalidStepList) throw invalidCompactPlan()

  const expandedSteps = compactSteps.map((step) => {
    if (!isCompactStep(step)) throw invalidCompactPlan()

    const [capabilityIndex, args] = step
    const hasInvalidCapabilityIndex =
      !Number.isSafeInteger(capabilityIndex) ||
      capabilityIndex < FIRST_CAPABILITY_INDEX ||
      capabilityIndex >= capabilities.length ||
      !hasOwn(capabilities, String(capabilityIndex)) ||
      !capabilities[capabilityIndex] ||
      typeof capabilities[capabilityIndex].name !== 'string' ||
      !isPlainArguments(args)

    if (hasInvalidCapabilityIndex) throw invalidCompactPlan()

    return { capability: capabilities[capabilityIndex].name, args }
  })

  const expandedPlan = {
    steps: expandedSteps,
    ...(hasDescription ? { description } : {}),
  }
  let encodedPlan: string

  try {
    encodedPlan = JSON.stringify(expandedPlan)
  } catch {
    throw invalidCompactPlan()
  }
  const exceedsExpandedPlanLimit =
    new TextEncoder().encode(encodedPlan).byteLength > MAX_EXPANDED_PLAN_BYTES

  if (exceedsExpandedPlanLimit) throw invalidCompactPlan()

  return expandedPlan
}
