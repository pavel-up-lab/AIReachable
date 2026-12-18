import type { Capability, Step } from '../types/index.js'
import { safeData } from './safe-data.js'

const MAX_STEPS = 16
const MAX_DESCRIPTION_BYTES = 2048
const PROPOSAL_FIELD_COUNT = 1
const PROPOSAL_WITH_DESCRIPTION_FIELD_COUNT = 2
const STEP_FIELD_COUNT = 2
const encoder = new TextEncoder()

const hasOwn = (value: object, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key)

export class CapabilityNotFoundError extends Error {}

export function parseProposal(
  rawProposal: unknown,
  registry: Map<string, Capability<unknown>>,
): { steps: Step[]; description?: string } {
  const proposal = safeData(rawProposal)
  const isInvalidProposal =
    !proposal ||
    Array.isArray(proposal) ||
    typeof proposal !== 'object' ||
    !hasOwn(proposal, 'steps') ||
    (hasOwn(proposal, 'description')
      ? Object.keys(proposal).length !== PROPOSAL_WITH_DESCRIPTION_FIELD_COUNT
      : Object.keys(proposal).length !== PROPOSAL_FIELD_COUNT)

  if (isInvalidProposal) throw new Error('invalid proposal')

  const hasDescription = hasOwn(proposal as object, 'description')
  const description = (proposal as { description?: unknown }).description
  const hasInvalidDescription =
    hasDescription &&
    (typeof description !== 'string' ||
      !description.trim() ||
      encoder.encode(description).length > MAX_DESCRIPTION_BYTES)

  if (hasInvalidDescription) throw new Error('invalid description')

  const steps = (proposal as { steps: unknown }).steps
  const isInvalidStepList = !Array.isArray(steps) || steps.length > MAX_STEPS

  if (isInvalidStepList) throw new Error('invalid steps')

  const validatedSteps = steps.map((step) => {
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

    if (isUnknownCapability) throw new CapabilityNotFoundError('unknown capability')

    return { capability, args }
  })

  return {
    steps: validatedSteps,
    ...(hasDescription ? { description: description as string } : {}),
  }
}
