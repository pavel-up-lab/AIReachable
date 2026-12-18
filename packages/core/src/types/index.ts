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

export type StandardSchemaV1<Input = unknown, Output = Input> = {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    readonly types?: { readonly input: Input; readonly output: Output }
    validate(
      value: unknown,
    ):
      | { readonly value: Output; readonly issues?: undefined }
      | { readonly issues: readonly { readonly message: string }[] }
      | Promise<
          | { readonly value: Output; readonly issues?: undefined }
          | { readonly issues: readonly { readonly message: string }[] }
        >
    readonly jsonSchema?: {
      readonly input: (options: { target: 'draft-2020-12' }) => Record<string, unknown>
      readonly output: (options: { target: 'draft-2020-12' }) => Record<string, unknown>
    }
  }
}

export type RuntimeSchema<T = unknown> =
  { parse(input: unknown): T } | StandardSchemaV1<unknown, T>

export type Principal = {
  readonly id: string
  readonly roles?: readonly string[]
  readonly permissions?: readonly string[]
}

export type ContextEnvelope<T = unknown> = {
  readonly data: T
  readonly revision: string
  readonly expiresAt?: number
}

export type CapabilityEffect =
  | 'read'
  | 'reversible-write'
  | 'irreversible-write'
  | 'external-action'
  /** @deprecated Use one of the declarative effects above. */
  | 'local'
  /** @deprecated Use one of the declarative effects above. */
  | 'backend'
  /** @deprecated Use one of the declarative effects above. */
  | 'unknown'

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical'

export type ExecutionPolicy = {
  readonly permissions?: readonly string[]
  readonly confirmation?: 'required' | 'none'
  /** User-interactive approval cannot be replaced by a headless caller. */
  readonly userInteraction?: 'required' | 'optional'
}

export type Capability<T = unknown, Result = unknown> = {
  name: string
  description: string
  parameters?: unknown
  schema: RuntimeSchema<T>
  /** Runtime-validates handler output before exposing it to callers. */
  resultSchema?: RuntimeSchema<Result>
  execute(args: T): Promise<Result> | Result
  available?(args: T): boolean | Promise<boolean>
  authorize?(args: T): boolean | Promise<boolean>
  effect: CapabilityEffect
  risk?: RiskLevel
  policy?: ExecutionPolicy
  /** Side-effect-free host check, repeated immediately before execution. */
  precondition?(
    args: T,
    context: ContextEnvelope,
    principal: Principal,
  ): boolean | Promise<boolean>
  /** Side-effect-free structured preview for trusted confirmation UI. */
  preview?(
    args: T,
    context: ContextEnvelope,
    principal: Principal,
  ): unknown | Promise<unknown>
  confirmation?: 'required' | 'none'
}

export type Step = { capability: string; args: unknown }
export type CompletedStep = { step: Step; index: number; result?: unknown }
export type RuntimeErrorCode =
  | 'INVALID_ARGUMENT'
  | 'INVALID_RESULT'
  | 'CAPABILITY_NOT_FOUND'
  | 'DENIED'
  | 'STALE_CONTEXT'
  | 'CONFLICT'
  | 'INTERACTION_REQUIRED'
  | 'CONFIRMATION_EXPIRED'
  | 'INVALID_CONFIRMATION'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'OUTCOME_UNKNOWN'
  | 'INTERNAL_ERROR'

export type RuntimeError = {
  code: RuntimeErrorCode
  message: string
  retryable: boolean
  outcome: 'not_started' | 'started' | 'unknown'
  traceId: string
  retryAfterMs?: number
}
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
    | 'invalid_result'
    | 'conflict'
    | 'confirmation_expired'
    | 'invalid_confirmation'
  outcomeUnknown: boolean
  error?: RuntimeError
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
      preview?: unknown
      previewToken?: string
      expiresAt?: number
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
      error?: RuntimeError
    }

export type RuntimeOptions = {
  planner: Planner
  capabilities: Capability<unknown>[]
  getContext(): unknown
  /** Revisioned context enables freshness checks without comparing incidental data. */
  getContextEnvelope?(): ContextEnvelope
  /** Trusted host principal. Proposal arguments are never interpreted as authority. */
  getPrincipal?(): Principal
  sessionId?: string
  confirmationTtlMs?: number
  now?(): number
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
