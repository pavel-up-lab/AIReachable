import type { Capability, PlanRequest } from '../types/index.js'
import { forbidden, safeData } from '../validation/safe-data.js'

const MAX_CAPABILITIES = 64
const MAX_GUIDANCE_BYTES = 32 * 1024
const encoder = new TextEncoder()

export function createRegistry(capabilities: Capability<unknown>[]) {
  if (capabilities.length > MAX_CAPABILITIES) throw new Error('capability registry limit')
  const registry = new Map<string, Capability<unknown>>()
  const guidance: PlanRequest['capabilities'] = []
  for (const capability of capabilities) {
    if (!/^[a-zA-Z][a-zA-Z0-9._-]{0,127}$/.test(capability.name) ||
        capability.name.split('.').some((part) => forbidden.has(part)) ||
        registry.has(capability.name) ||
        typeof capability.description !== 'string' || !capability.description.trim() ||
        !['local', 'backend', 'unknown'].includes(capability.effect) ||
        (capability.authorize !== undefined && typeof capability.authorize !== 'function') ||
        (capability.confirmation !== undefined && !['required', 'none'].includes(capability.confirmation))) {
      throw new Error('invalid capability declaration')
    }
    guidance.push({
      name: capability.name, description: capability.description,
      ...(capability.parameters === undefined ? {} : { parameters: safeData(capability.parameters) }),
    })
    if (encoder.encode(JSON.stringify(guidance)).length > MAX_GUIDANCE_BYTES) {
      throw new Error('capability guidance limit')
    }
    registry.set(capability.name, capability)
  }
  return { registry, guidance }
}
