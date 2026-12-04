import type { Capability, Step } from '../types/index.js'
import { safeData } from './safe-data.js'

const MAX_STEPS = 16
const own = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key)

export function parseProposal(raw: unknown, registry: Map<string, Capability<unknown>>): Step[] {
  const proposal = safeData(raw)
  if (!proposal || Array.isArray(proposal) || typeof proposal !== 'object' ||
      Object.keys(proposal).length !== 1 || !own(proposal, 'steps')) throw new Error('invalid proposal')
  const steps = (proposal as { steps: unknown }).steps
  if (!Array.isArray(steps) || steps.length > MAX_STEPS) throw new Error('invalid steps')
  return steps.map((step) => {
    if (!step || Array.isArray(step) || typeof step !== 'object' ||
        Object.keys(step).length !== 2 || !own(step, 'capability') || !own(step, 'args')) {
      throw new Error('invalid step')
    }
    const { capability, args } = step as Step
    if (typeof capability !== 'string' || !registry.has(capability)) throw new Error('unknown capability')
    return { capability, args }
  })
}
