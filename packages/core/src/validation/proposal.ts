import type { Capability, Step } from '../types/index.js'
import { safeData } from './safe-data.js'

const MAX_STEPS = 16
const PROPOSAL_FIELD_COUNT = 1
const STEP_FIELD_COUNT = 2

const hasOwn = (value: object, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key)

export function parseProposal(
  rawProposal: unknown,
  registry: Map<string, Capability<unknown>>,
): Step[] {
  const proposal = safeData(rawProposal)
  const isInvalidProposal =
    !proposal ||
    Array.isArray(proposal) ||
    typeof proposal !== 'object' ||
    Object.keys(proposal).length !== PROPOSAL_FIELD_COUNT ||
    !hasOwn(proposal, 'steps')

  if (isInvalidProposal) throw new Error('invalid proposal')

  const steps = (proposal as { steps: unknown }).steps
  const isInvalidStepList = !Array.isArray(steps) || steps.length > MAX_STEPS

  if (isInvalidStepList) throw new Error('invalid steps')

  return steps.map((step) => {
    const isInvalidStep =
      !step ||
      Array.isArray(step) ||
      typeof step !== 'object' ||
      Object.keys(step).length !== STEP_FIELD_COUNT ||
      !hasOwn(step, 'capability') ||
      !hasOwn(step, 'args')

    if (isInvalidStep) {
      throw new Error('invalid step')
    }

    const { capability, args } = step as Step
    const isUnknownCapability =
      typeof capability !== 'string' || !registry.has(capability)

    if (isUnknownCapability) throw new Error('unknown capability')

    return { capability, args }
  })
}
