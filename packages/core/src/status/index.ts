import type { CompletedStep, RuntimeStatus, Step } from '../types/index.js'

export type PlanSummary = {
  status: RuntimeStatus['status']
  completed: { index: number; capability: string }[]
  current: {
    index: number
    capability: string
    state: 'pending' | 'failed' | 'rejected'
    reason?: Extract<RuntimeStatus, { status: 'failed' }>['failed']['reason']
    outcomeUnknown?: boolean
  } | null
  remaining: { capability: string }[]
}

const CURRENT_STEP_OFFSET = 1
const FIRST_UNATTEMPTED_STEP = 0

/** Exhaustive branch helpers; no status data or arguments are logged. */
export function isPending(
  status: RuntimeStatus,
): status is Extract<RuntimeStatus, { status: 'pending' }> {
  return status.status === 'pending'
}

export function isFailure(
  status: RuntimeStatus,
): status is Extract<RuntimeStatus, { status: 'failed' }> {
  return status.status === 'failed'
}

export function progress(status: RuntimeStatus): {
  completed: CompletedStep[]
  unattempted: Step[]
} {
  return { completed: status.completed, unattempted: status.unattempted }
}

/** UI-ready plan progress without exposing model arguments or promising rollback. */
export function summarizePlan(status: RuntimeStatus): PlanSummary {
  const completed = status.completed.map(({ index, step }) => ({
    index,
    capability: step.capability,
  }))

  let current: PlanSummary['current'] = null
  if (status.status === 'pending') {
    current = {
      index: status.pending.index,
      capability: status.pending.step.capability,
      state: 'pending',
    }
  } else if (status.status === 'failed') {
    current = {
      index: status.failed.index,
      capability: status.failed.step.capability,
      state: 'failed',
      reason: status.failed.reason,
      outcomeUnknown: status.failed.outcomeUnknown,
    }
  } else if (status.status === 'rejected') {
    current = {
      index: status.declined.index,
      capability: status.declined.step.capability,
      state: 'rejected',
    }
  }

  // `unattempted` includes the current step for pending/rejected, but excludes it for failed.
  const includesCurrentStep =
    status.status === 'pending' || status.status === 'rejected'
  const firstRemainingIndex = includesCurrentStep
    ? CURRENT_STEP_OFFSET
    : FIRST_UNATTEMPTED_STEP

  const remaining = status.unattempted
    .slice(firstRemainingIndex)
    .map((step) => ({ capability: step.capability }))

  return { status: status.status, completed, current, remaining }
}
