import type {
  Capability,
  CompletedStep,
  FailedStep,
  PlanRequest,
  RuntimeStatus,
  RuntimeError,
  Step,
} from '../types/index.js'
import { safeData } from '../validation/safe-data.js'
import { parseSchema } from '../validation/schema.js'
import { errorForReason } from './errors.js'

type FailedReason = FailedStep['reason']
const NEXT_STEP_OFFSET = 1

type EmptyStatus =
  | 'no_changes'
  | 'invalid_plan'
  | 'planner_error'
  | 'context_error'
  | 'stale_planning'
  | 'cancelled'

export function emptyResult(
  status: EmptyStatus,
  description?: string,
  error?: RuntimeError,
): RuntimeStatus {
  return {
    status,
    completed: [],
    unattempted: [],
    ...(error === undefined ? {} : { error }),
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
  const error = errorForReason(reason)

  return {
    status: 'failed',
    completed,
    failed: {
      index,
      step: failedStep,
      reason,
      outcomeUnknown: reason === 'execution_error' || reason === 'invalid_result',
      error,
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
  confirmationData?: {
    preview?: unknown
    previewToken: string
    expiresAt: number
  },
): RuntimeStatus {
  const stepAwaitingConfirmation = steps[index]!

  return {
    status: 'pending',
    completed,
    pending: { index, step: stepAwaitingConfirmation },
    effect,
    plan: steps.slice(),
    unattempted: steps.slice(index),
    ...confirmationData,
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
export async function parseStepArguments(
  capability: Capability<unknown>,
  step: Step,
): Promise<unknown> {
  const parsedArguments = safeData(await parseSchema(capability.schema, step.args))
  const argumentsWereTransformed =
    JSON.stringify(parsedArguments) !== JSON.stringify(step.args)

  if (argumentsWereTransformed) throw new Error('invalid arguments')

  return parsedArguments
}
