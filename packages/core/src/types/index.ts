export type PlanRequest = {
  instruction: string
  capabilities: { name: string; description: string; parameters?: unknown }[]
  context: unknown
  /** Ask the planner for an optional human-readable explanation. */
  includeDescription?: boolean
  signal?: AbortSignal
}

export type RequestOptions = { includeDescription?: boolean }

/** The application chooses which planning implementation/model to supply. */
export type Planner = { propose(request: PlanRequest): Promise<unknown> }

export type Capability<T = unknown> = {
  name: string
  description: string
  parameters?: unknown
  schema: { parse(input: unknown): T }
  execute(args: T): Promise<unknown> | unknown
  available?(args: T): boolean | Promise<boolean>
  authorize?(args: T): boolean | Promise<boolean>
  effect: 'local' | 'backend' | 'unknown'
  confirmation?: 'required' | 'none'
}

export type Step = { capability: string; args: unknown }
export type CompletedStep = { step: Step; index: number }
export type FailedStep = {
  step: Step
  index: number
  reason:
    | 'invalid_args'
    | 'unavailable'
    | 'denied'
    | 'stale'
    | 'cancelled'
    | 'execution_error'
    | 'check_error'
  outcomeUnknown: boolean
}
/** Optional model-authored explanation; informative only, never approval or authority. */
type PlanDescription = { description?: string }
type Progress = { completed: CompletedStep[]; unattempted: Step[] } & PlanDescription
export type RuntimeStatus =
  | ({ status: 'completed' } & Progress)
  | ({ status: 'no_changes'; completed: []; unattempted: [] } & PlanDescription)
  | ({
      status: 'pending'
      pending: CompletedStep
      effect: Capability['effect']
      plan: Step[]
    } & Progress)
  | ({ status: 'failed'; failed: FailedStep } & Progress)
  | ({ status: 'rejected'; declined: CompletedStep } & Progress)
  | {
      status:
        | 'invalid_plan'
        | 'planner_error'
        | 'context_error'
        | 'stale_planning'
        | 'cancelled'
      completed: []
      unattempted: []
    }

export type RuntimeOptions = {
  planner: Planner
  capabilities: Capability<unknown>[]
  getContext(): unknown
  /** Metadata only; callbacks must not receive instructions, arguments or context. */
  onEvent?(event: RuntimeEvent): void
}

export type RuntimeEvent =
  | { type: 'planning_start' | 'planning_end'; capabilityCount: number }
  | {
      type: 'step_check' | 'step_execute' | 'confirmation_required'
      index: number
      capability: string
    }
  | { type: 'result'; status: RuntimeStatus['status']; completedCount: number }
