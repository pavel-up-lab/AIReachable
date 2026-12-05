import type { Capability, CompletedStep, FailedStep, PlanRequest, RuntimeStatus, Step } from '../types/index.js'
import { safeData } from '../validation/safe-data.js'

type FailedReason = FailedStep['reason']
type EmptyStatus = 'no_changes' | 'invalid_plan' | 'planner_error' | 'context_error' | 'stale_planning' | 'cancelled'

export function emptyResult(status: EmptyStatus): RuntimeStatus {
  return { status, completed: [], unattempted: [] }
}

export function failure(
  steps: Step[],
  index: number,
  completed: CompletedStep[],
  reason: FailedReason,
): RuntimeStatus {
  return {
    status: 'failed',
    completed,
    failed: { index, step: steps[index]!, reason, outcomeUnknown: reason === 'execution_error' },
    unattempted: steps.slice(index + 1),
  }
}

export function rejection(steps: Step[], index: number, completed: CompletedStep[]): RuntimeStatus {
  return {
    status: 'rejected',
    completed,
    declined: { index, step: steps[index]! },
    unattempted: steps.slice(index),
  }
}

export function confirmation(
  steps: Step[],
  index: number,
  completed: CompletedStep[],
  effect: Capability['effect'],
): RuntimeStatus {
  return {
    status: 'pending',
    completed,
    pending: { index, step: steps[index]! },
    effect,
    plan: steps.slice(),
    unattempted: steps.slice(index),
  }
}

export function completedResult(completed: CompletedStep[]): RuntimeStatus {
  return { status: 'completed', completed, unattempted: [] }
}

export function plannerCapabilities(guidance: PlanRequest['capabilities']): PlanRequest['capabilities'] {
  return guidance.map(({ name, description, parameters }) => ({
    name,
    description,
    ...(parameters === undefined ? {} : { parameters: safeData(parameters) }),
  }))
}

/** Revalidate the original data after parsing: schemas may transform or drop fields. */
export function parseStepArguments(capability: Capability<unknown>, step: Step): unknown {
  const parsed = safeData(capability.schema.parse(safeData(step.args)))
  if (JSON.stringify(parsed) !== JSON.stringify(step.args)) throw new Error('invalid arguments')
  return parsed
}
