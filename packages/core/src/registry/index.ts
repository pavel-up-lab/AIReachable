import type { Capability, PlanRequest } from '../types/index.js'
import { forbidden, safeData } from '../validation/safe-data.js'

const MAX_CAPABILITIES = 64
const BYTES_PER_KIBIBYTE = 1024
const MAX_GUIDANCE_BYTES = 32 * BYTES_PER_KIBIBYTE

const CAPABILITY_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9._-]{0,127}$/
const ALLOWED_EFFECTS = ['local', 'backend', 'unknown']
const ALLOWED_CONFIRMATIONS = ['required', 'none']

const encoder = new TextEncoder()

function validateCapability(
  capability: Capability<unknown>,
  registry: Map<string, Capability<unknown>>,
): void {
  const isUnsafeName =
    typeof capability.name !== 'string' ||
    !CAPABILITY_NAME_PATTERN.test(capability.name) ||
    capability.name.split('.').some((part) => forbidden.has(part))

  if (isUnsafeName) {
    throw new Error(
      'invalid capability declaration: name must be a safe identifier (1–128 characters)',
    )
  }

  const isDuplicateName = registry.has(capability.name)

  if (isDuplicateName) {
    throw new Error(
      `invalid capability declaration: duplicate name "${capability.name}"`,
    )
  }

  const hasInvalidDescription =
    typeof capability.description !== 'string' || !capability.description.trim()

  if (hasInvalidDescription) {
    throw new Error('invalid capability declaration: description must be nonempty')
  }

  const hasInvalidEffect = !ALLOWED_EFFECTS.includes(capability.effect)

  if (hasInvalidEffect) {
    throw new Error(
      'invalid capability declaration: effect must be local, backend or unknown',
    )
  }

  const hasInvalidSchema =
    !capability.schema || typeof capability.schema.parse !== 'function'

  if (hasInvalidSchema) {
    throw new Error('invalid capability declaration: schema.parse must be a function')
  }

  const hasInvalidExecute = typeof capability.execute !== 'function'

  if (hasInvalidExecute) {
    throw new Error('invalid capability declaration: execute must be a function')
  }

  const hasInvalidAvailabilityCheck =
    capability.available !== undefined && typeof capability.available !== 'function'

  if (hasInvalidAvailabilityCheck) {
    throw new Error('invalid capability declaration: available must be a function')
  }

  const hasInvalidAuthorizationCheck =
    capability.authorize !== undefined && typeof capability.authorize !== 'function'

  if (hasInvalidAuthorizationCheck) {
    throw new Error('invalid capability declaration: authorize must be a function')
  }

  const hasInvalidConfirmation =
    capability.confirmation !== undefined &&
    !ALLOWED_CONFIRMATIONS.includes(capability.confirmation)

  if (hasInvalidConfirmation) {
    throw new Error(
      'invalid capability declaration: confirmation must be required or none',
    )
  }
}

function guidanceFor(
  capability: Capability<unknown>,
): PlanRequest['capabilities'][number] {
  return {
    name: capability.name,
    description: capability.description,
    ...(capability.parameters === undefined
      ? {}
      : { parameters: safeData(capability.parameters) }),
  }
}

export function createRegistry(capabilities: Capability<unknown>[]) {
  const exceedsCapabilityLimit = capabilities.length > MAX_CAPABILITIES
  if (exceedsCapabilityLimit) throw new Error('capability registry limit')

  const registry = new Map<string, Capability<unknown>>()
  const guidance: PlanRequest['capabilities'] = []

  for (const capability of capabilities) {
    validateCapability(capability, registry)
    guidance.push(guidanceFor(capability))

    const exceedsGuidanceLimit =
      encoder.encode(JSON.stringify(guidance)).length > MAX_GUIDANCE_BYTES

    if (exceedsGuidanceLimit) {
      throw new Error('capability guidance limit')
    }

    registry.set(capability.name, capability)
  }

  return { registry, guidance }
}
