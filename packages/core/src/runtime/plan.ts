import type {
  Capability,
  CompletedStep,
  FailedStep,
  PlanRequest,
  RuntimeStatus,
  Step,
} from '../types/index.js'
import { safeData } from '../validation/safe-data.js'

type FailedReason = FailedStep['reason']
const NEXT_STEP_OFFSET = 1

type EmptyStatus =
  | 'no_changes'
  | 'invalid_plan'
  | 'planner_error'
  | 'context_error'
  | 'stale_planning'
  | 'cancelled'

export function emptyResult(status: EmptyStatus, description?: string): RuntimeStatus {
  return {
    status,
    completed: [],
    unattempted: [],
    ...(description === undefined ? {} : { description }),
  }
}

export function failure(
  steps: Step[],
  index: number,
  completed: CompletedStep[],
  reason: FailedReason,
  description?: string,
): RuntimeStatus {
  const failedStep = steps[index]!

  return {
    status: 'failed',
    completed,
    failed: {
      index,
      step: failedStep,
      reason,
      outcomeUnknown: reason === 'execution_error',
    },
    unattempted: steps.slice(index + NEXT_STEP_OFFSET),
    ...(description === undefined ? {} : { description }),
  }
}

export function rejection(
  steps: Step[],
  index: number,
  completed: CompletedStep[],
  description?: string,
): RuntimeStatus {
  const declinedStep = steps[index]!

  return {
    status: 'rejected',
    completed,
    declined: { index, step: declinedStep },
    unattempted: steps.slice(index),
    ...(description === undefined ? {} : { description }),
  }
}

export function confirmation(
  steps: Step[],
  index: number,
  completed: CompletedStep[],
  effect: Capability['effect'],
  description?: string,
): RuntimeStatus {
  const stepAwaitingConfirmation = steps[index]!

  return {
    status: 'pending',
    completed,
    pending: { index, step: stepAwaitingConfirmation },
    effect,
    plan: steps.slice(),
    unattempted: steps.slice(index),
    ...(description === undefined ? {} : { description }),
  }
}

export function completedResult(
  completed: CompletedStep[],
  description?: string,
): RuntimeStatus {
  return {
    status: 'completed',
    completed,
    unattempted: [],
    ...(description === undefined ? {} : { description }),
  }
}

export function plannerCapabilities(
  guidance: PlanRequest['capabilities'],
): PlanRequest['capabilities'] {
  return guidance.map((capability) => ({
    name: capability.name,
    description: capability.description,
    ...(capability.parameters === undefined
      ? {}
      : { parameters: safeData(capability.parameters) }),
  }))
}

/** Revalidate the original data after parsing: schemas may transform or drop fields. */
export function parseStepArguments(
  capability: Capability<unknown>,
  step: Step,
): unknown {
  const parsedArguments = safeData(capability.schema.parse(safeData(step.args)))
  const argumentsWereTransformed =
    JSON.stringify(parsedArguments) !== JSON.stringify(step.args)

  if (argumentsWereTransformed) throw new Error('invalid arguments')

  return parsedArguments
}
