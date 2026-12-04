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

/** Exhaustive branch helpers; no status data or arguments are logged. */
export function isPending(status: RuntimeStatus): status is Extract<RuntimeStatus, { status: 'pending' }> {
  return status.status === 'pending'
}

export function isFailure(status: RuntimeStatus): status is Extract<RuntimeStatus, { status: 'failed' }> {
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
  const completed = status.completed.map(({ index, step }) => ({ index, capability: step.capability }))
  const current = status.status === 'pending'
    ? { index: status.pending.index, capability: status.pending.step.capability, state: 'pending' as const }
    : status.status === 'failed'
      ? {
          index: status.failed.index, capability: status.failed.step.capability,
          state: 'failed' as const, reason: status.failed.reason,
          outcomeUnknown: status.failed.outcomeUnknown,
        }
      : status.status === 'rejected'
        ? { index: status.declined.index, capability: status.declined.step.capability, state: 'rejected' as const }
        : null
  // `unattempted` includes the current step for pending/rejected, but excludes it for failed.
  const remaining = status.unattempted
    .slice(status.status === 'pending' || status.status === 'rejected' ? 1 : 0)
    .map((step) => ({ capability: step.capability }))
  return { status: status.status, completed, current, remaining }
}
