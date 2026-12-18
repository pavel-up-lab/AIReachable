import type { Capability, PlanRequest } from '../types/index.js'
import { forbidden, safeData } from '../validation/safe-data.js'
import { exportInputSchema } from '../validation/schema.js'

const MAX_CAPABILITIES = 64
const BYTES_PER_KIBIBYTE = 1024
const MAX_GUIDANCE_BYTES = 32 * BYTES_PER_KIBIBYTE

const CAPABILITY_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9._-]{0,127}$/
const ALLOWED_EFFECTS = [
  'read',
  'reversible-write',
  'irreversible-write',
  'external-action',
  'local',
  'backend',
  'unknown',
]
const ALLOWED_CONFIRMATIONS = ['required', 'none']
const ALLOWED_RISKS = ['low', 'medium', 'high', 'critical']
const ALLOWED_INTERACTIONS = ['required', 'optional']
const PERMISSION_PATTERN = /^[a-zA-Z][a-zA-Z0-9:._-]{0,127}$/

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
    !capability.schema ||
    (typeof (capability.schema as { parse?: unknown }).parse !== 'function' &&
      typeof (capability.schema as { '~standard'?: { validate?: unknown } })[
        '~standard'
      ]?.validate !== 'function')

  if (hasInvalidSchema) {
    throw new Error(
      'invalid capability declaration: schema.parse or Standard Schema V1 validate must be a function',
    )
  }

  const isStandardInputSchema = '~standard' in capability.schema
  const lacksExportableInput =
    isStandardInputSchema &&
    capability.parameters === undefined &&
    exportInputSchema(capability.schema) === undefined
  if (lacksExportableInput) {
    throw new Error(
      'invalid capability declaration: Standard Schema input needs a JSON Schema converter or explicit parameters',
    )
  }

  const hasInvalidResultSchema =
    capability.resultSchema !== undefined &&
    typeof (capability.resultSchema as { parse?: unknown }).parse !== 'function' &&
    typeof (capability.resultSchema as { '~standard'?: { validate?: unknown } })[
      '~standard'
    ]?.validate !== 'function'

  if (hasInvalidResultSchema) {
    throw new Error(
      'invalid capability declaration: resultSchema.parse or Standard Schema V1 validate must be a function',
    )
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

  if (capability.risk !== undefined && !ALLOWED_RISKS.includes(capability.risk)) {
    throw new Error('invalid capability declaration: risk is invalid')
  }

  const policy = capability.policy
  const hasInvalidPolicy =
    policy !== undefined &&
    (!policy ||
      typeof policy !== 'object' ||
      (policy.confirmation !== undefined &&
        !ALLOWED_CONFIRMATIONS.includes(policy.confirmation)) ||
      (policy.userInteraction !== undefined &&
        !ALLOWED_INTERACTIONS.includes(policy.userInteraction)) ||
      (policy.permissions !== undefined &&
        (!Array.isArray(policy.permissions) ||
          policy.permissions.some(
            (permission) =>
              typeof permission !== 'string' || !PERMISSION_PATTERN.test(permission),
          ) ||
          new Set(policy.permissions).size !== policy.permissions.length)))

  if (hasInvalidPolicy) {
    throw new Error('invalid capability declaration: policy is invalid')
  }

  const disablesSensitiveConfirmation =
    policy?.confirmation === 'none' &&
    (capability.risk === 'critical' || policy.userInteraction === 'required')
  if (disablesSensitiveConfirmation) {
    throw new Error(
      'invalid capability declaration: critical or user-interactive actions require confirmation',
    )
  }

  if (
    capability.precondition !== undefined &&
    typeof capability.precondition !== 'function'
  ) {
    throw new Error('invalid capability declaration: precondition must be a function')
  }

  if (capability.preview !== undefined && typeof capability.preview !== 'function') {
    throw new Error('invalid capability declaration: preview must be a function')
  }
}

function guidanceFor(
  capability: Capability<unknown>,
): PlanRequest['capabilities'][number] {
  return {
    name: capability.name,
    description: capability.description,
    ...(capability.parameters === undefined &&
    exportInputSchema(capability.schema) === undefined
      ? {}
      : {
          parameters: safeData(
            capability.parameters ?? exportInputSchema(capability.schema),
          ),
        }),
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
