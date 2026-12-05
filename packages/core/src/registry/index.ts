import type { Capability, PlanRequest } from '../types/index.js'
import { forbidden, safeData } from '../validation/safe-data.js'

const MAX_CAPABILITIES = 64
const MAX_GUIDANCE_BYTES = 32 * 1024
const CAPABILITY_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9._-]{0,127}$/
const ALLOWED_EFFECTS = ['local', 'backend', 'unknown']
const ALLOWED_CONFIRMATIONS = ['required', 'none']
const encoder = new TextEncoder()

function validateCapability(
  capability: Capability<unknown>,
  registry: Map<string, Capability<unknown>>,
): void {
  if (
    typeof capability.name !== 'string' ||
    !CAPABILITY_NAME_PATTERN.test(capability.name) ||
    capability.name.split('.').some((part) => forbidden.has(part))
  ) {
    throw new Error(
      'invalid capability declaration: name must be a safe identifier (1–128 characters)',
    )
  }
  if (registry.has(capability.name)) {
    throw new Error(
      `invalid capability declaration: duplicate name "${capability.name}"`,
    )
  }
  if (typeof capability.description !== 'string' || !capability.description.trim()) {
    throw new Error('invalid capability declaration: description must be nonempty')
  }
  if (!ALLOWED_EFFECTS.includes(capability.effect)) {
    throw new Error(
      'invalid capability declaration: effect must be local, backend or unknown',
    )
  }
  if (!capability.schema || typeof capability.schema.parse !== 'function') {
    throw new Error('invalid capability declaration: schema.parse must be a function')
  }
  if (typeof capability.execute !== 'function') {
    throw new Error('invalid capability declaration: execute must be a function')
  }
  if (
    capability.available !== undefined &&
    typeof capability.available !== 'function'
  ) {
    throw new Error('invalid capability declaration: available must be a function')
  }
  if (
    capability.authorize !== undefined &&
    typeof capability.authorize !== 'function'
  ) {
    throw new Error('invalid capability declaration: authorize must be a function')
  }
  if (
    capability.confirmation !== undefined &&
    !ALLOWED_CONFIRMATIONS.includes(capability.confirmation)
  ) {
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
  if (capabilities.length > MAX_CAPABILITIES)
    throw new Error('capability registry limit')
  const registry = new Map<string, Capability<unknown>>()
  const guidance: PlanRequest['capabilities'] = []
  for (const capability of capabilities) {
    validateCapability(capability, registry)
    guidance.push(guidanceFor(capability))
    if (encoder.encode(JSON.stringify(guidance)).length > MAX_GUIDANCE_BYTES) {
      throw new Error('capability guidance limit')
    }
    registry.set(capability.name, capability)
  }
  return { registry, guidance }
}
