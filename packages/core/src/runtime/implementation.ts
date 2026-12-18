import type {
  Capability,
  CompletedStep,
  ContextEnvelope,
  PlanRequest,
  RequestOptions,
  RuntimeEvent,
  RuntimeOptions,
  RuntimeStatus,
  Principal,
  Step,
} from '../types/index.js'
import { createRegistry } from '../registry/index.js'
import { CapabilityNotFoundError, parseProposal } from '../validation/proposal.js'
import { publicStatus, safeData, snapshot } from '../validation/safe-data.js'
import {
  completedResult,
  confirmation,
  emptyResult,
  failure,
  parseStepArguments,
  plannerCapabilities,
  rejection,
} from './plan.js'
import { checkStep } from './checks.js'
import { parseSchema } from '../validation/schema.js'
import { runtimeError, traceId } from './errors.js'

const encoder = new TextEncoder()

const MAX_INSTRUCTION_BYTES = 4096
const FIRST_STEP_INDEX = 0
const DEFAULT_CONFIRMATION_TTL_MS = 5 * 60_000

type PendingPlan = {
  steps: Step[]
  index: number
  completed: CompletedStep[]
  context: string
  contextRevision: string
  principal: string
  previewToken: string
  expiresAt: number
  description?: string
}

export class CapabilityRuntime {
  private readonly registry: Map<string, Capability<unknown>>
  private readonly guidance: PlanRequest['capabilities']
  private pending?: PendingPlan
  private settledConfirmation?: PendingPlan
  private busy = false

  private now(): number {
    return this.options.now?.() ?? Date.now()
  }

  private contextEnvelope(): ContextEnvelope {
    const supplied = this.options.getContextEnvelope?.()
    const legacyContext = supplied === undefined ? this.options.getContext() : undefined
    const envelope =
      supplied ??
      ({
        data: legacyContext,
        revision: snapshot(legacyContext),
      } satisfies ContextEnvelope)
    const invalidEnvelope =
      !envelope ||
      typeof envelope !== 'object' ||
      typeof envelope.revision !== 'string' ||
      !envelope.revision ||
      (envelope.expiresAt !== undefined &&
        (!Number.isFinite(envelope.expiresAt) || envelope.expiresAt <= this.now()))

    if (invalidEnvelope) throw new Error('stale context')

    return safeData(envelope) as ContextEnvelope
  }

  private principal(): Principal {
    const principal = this.options.getPrincipal?.() ?? { id: 'anonymous' }
    const invalidPrincipal =
      !principal ||
      typeof principal.id !== 'string' ||
      !principal.id ||
      (principal.roles !== undefined && !Array.isArray(principal.roles)) ||
      (principal.roles?.some((role) => typeof role !== 'string' || !role) ?? false) ||
      (principal.permissions !== undefined && !Array.isArray(principal.permissions)) ||
      (principal.permissions?.some(
        (permission) => typeof permission !== 'string' || !permission,
      ) ??
        false)

    if (invalidPrincipal) throw new Error('invalid principal')

    return safeData(principal) as Principal
  }

  constructor(private readonly options: RuntimeOptions) {
    const invalidConfirmationTtl =
      options.confirmationTtlMs !== undefined &&
      (!Number.isSafeInteger(options.confirmationTtlMs) ||
        options.confirmationTtlMs < 1)
    if (invalidConfirmationTtl) {
      throw new TypeError('confirmationTtlMs must be a positive safe integer')
    }

    if (
      options.sessionId !== undefined &&
      (typeof options.sessionId !== 'string' || !options.sessionId)
    ) {
      throw new TypeError('sessionId must be a nonempty string')
    }

    const { registry, guidance } = createRegistry(options.capabilities)

    this.registry = registry
    this.guidance = guidance
  }

  private emit(event: RuntimeEvent): void {
    try {
      this.options.onEvent?.(event)
    } catch {
      /* diagnostics must not affect host actions */
    }
  }

  private result(status: RuntimeStatus): RuntimeStatus {
    const publicResult = publicStatus(status)

    this.emit({
      type: 'result',
      status: publicResult.status,
      completedCount: publicResult.completed.length,
    })

    return publicResult
  }

  async request(instruction: string, signal?: AbortSignal): Promise<RuntimeStatus>
  async request(
    instruction: string,
    options: RequestOptions,
    signal?: AbortSignal,
  ): Promise<RuntimeStatus>
  async request(
    instruction: string,
    optionsOrSignal?: RequestOptions | AbortSignal,
    signal?: AbortSignal,
  ): Promise<RuntimeStatus> {
    const usesLegacySignal =
      typeof AbortSignal !== 'undefined' && optionsOrSignal instanceof AbortSignal
    const options = usesLegacySignal
      ? undefined
      : (optionsOrSignal as RequestOptions | undefined)
    const requestSignal = usesLegacySignal ? (optionsOrSignal as AbortSignal) : signal

    const hasUnresolvedAction = this.busy || this.pending
    if (hasUnresolvedAction)
      throw new Error('runtime busy: resolve or reject pending plan first')

    const isInvalidInstruction =
      typeof instruction !== 'string' ||
      !instruction.trim() ||
      encoder.encode(instruction).length > MAX_INSTRUCTION_BYTES

    if (isInvalidInstruction) {
      return this.result(emptyResult('invalid_plan'))
    }

    this.busy = true

    try {
      if (requestSignal?.aborted) return this.result(emptyResult('cancelled'))

      let proposal: unknown
      let plannerContext: unknown
      let initialContextSnapshot: string

      try {
        plannerContext = safeData(this.options.getContext())
        initialContextSnapshot = JSON.stringify(plannerContext)
      } catch {
        return this.result(emptyResult('context_error'))
      }

      this.emit({ type: 'planning_start', capabilityCount: this.guidance.length })

      try {
        proposal = await this.options.planner.propose({
          instruction,
          capabilities: plannerCapabilities(this.guidance),
          context: plannerContext,
          ...(options?.includeDescription === true ? { includeDescription: true } : {}),
          signal: requestSignal,
        })
      } catch {
        return this.result(emptyResult('planner_error'))
      } finally {
        this.emit({ type: 'planning_end', capabilityCount: this.guidance.length })
      }

      if (requestSignal?.aborted) return this.result(emptyResult('cancelled'))

      let currentContextSnapshot: string

      try {
        currentContextSnapshot = snapshot(this.options.getContext())
      } catch {
        return this.result(emptyResult('context_error'))
      }

      const contextChangedDuringPlanning =
        currentContextSnapshot !== initialContextSnapshot

      if (contextChangedDuringPlanning) {
        return this.result(emptyResult('stale_planning'))
      }

      let plan: { steps: Step[]; description?: string }

      try {
        plan = parseProposal(proposal, this.registry)
      } catch (cause) {
        return this.result(
          emptyResult(
            'invalid_plan',
            undefined,
            cause instanceof CapabilityNotFoundError
              ? runtimeError('CAPABILITY_NOT_FOUND')
              : undefined,
          ),
        )
      }

      const hasNoSteps = plan.steps.length === 0
      if (hasNoSteps) return this.result(emptyResult('no_changes', plan.description))

      return this.result(
        await this.run(
          plan.steps,
          FIRST_STEP_INDEX,
          [],
          plan.description,
          requestSignal,
        ),
      )
    } finally {
      this.busy = false
    }
  }

  /** Run an untrusted, externally authored proposal through the same checks as a model plan. */
  async submit(
    proposal: unknown,
    signal?: AbortSignal,
    expectedContext?: unknown,
  ): Promise<RuntimeStatus> {
    const hasUnresolvedAction = this.busy || this.pending
    if (hasUnresolvedAction)
      throw new Error('runtime busy: resolve or reject pending plan first')

    this.busy = true

    try {
      if (signal?.aborted) return this.result(emptyResult('cancelled'))

      let contextBeforeValidation: string

      try {
        contextBeforeValidation = snapshot(this.options.getContext())
      } catch {
        return this.result(emptyResult('context_error'))
      }

      if (expectedContext !== undefined) {
        let expectedContextSnapshot: string

        try {
          expectedContextSnapshot = snapshot(expectedContext)
        } catch {
          return this.result(emptyResult('invalid_plan'))
        }

        if (expectedContextSnapshot !== contextBeforeValidation) {
          return this.result(emptyResult('stale_planning'))
        }
      }

      let plan: { steps: Step[]; description?: string }

      try {
        plan = parseProposal(proposal, this.registry)
      } catch (cause) {
        return this.result(
          emptyResult(
            'invalid_plan',
            undefined,
            cause instanceof CapabilityNotFoundError
              ? runtimeError('CAPABILITY_NOT_FOUND')
              : undefined,
          ),
        )
      }

      if (signal?.aborted) return this.result(emptyResult('cancelled'))

      try {
        if (snapshot(this.options.getContext()) !== contextBeforeValidation) {
          return this.result(emptyResult('stale_planning'))
        }
      } catch {
        return this.result(emptyResult('context_error'))
      }

      if (plan.steps.length === 0)
        return this.result(emptyResult('no_changes', plan.description))

      return this.result(
        await this.run(plan.steps, FIRST_STEP_INDEX, [], plan.description, signal),
      )
    } finally {
      this.busy = false
    }
  }

  /** Prepare an externally authored proposal without granting it confirmation authority. */
  prepare(
    proposal: unknown,
    signal?: AbortSignal,
    expectedContext?: unknown,
  ): Promise<RuntimeStatus> {
    return this.submit(proposal, signal, expectedContext)
  }

  /** Expose only inert planner guidance and context to an explicitly trusted host. */
  describe(): Pick<PlanRequest, 'capabilities' | 'context'> {
    return {
      capabilities: plannerCapabilities(this.guidance),
      context: safeData(this.options.getContext()),
    }
  }

  async confirm(signal?: AbortSignal): Promise<RuntimeStatus> {
    return this.commit(this.pending?.previewToken, 'ui', signal)
  }

  async commit(
    previewToken: string | undefined,
    approval: 'ui' | 'programmatic' | 'external',
    signal?: AbortSignal,
  ): Promise<RuntimeStatus> {
    const cannotResume = this.busy || !this.pending
    if (cannotResume) {
      const replayed = this.settledConfirmation
      if (previewToken && replayed?.previewToken === previewToken) {
        return this.result(
          failure(
            replayed.steps,
            replayed.index,
            replayed.completed,
            'invalid_confirmation',
            replayed.description,
          ),
        )
      }

      throw new Error('no resumable plan')
    }

    this.busy = true
    const pendingPlan = this.pending!
    this.pending = undefined
    this.settledConfirmation = pendingPlan

    try {
      if (previewToken !== pendingPlan.previewToken) {
        return this.result(
          failure(
            pendingPlan.steps,
            pendingPlan.index,
            pendingPlan.completed,
            'invalid_confirmation',
            pendingPlan.description,
          ),
        )
      }

      if (this.now() >= pendingPlan.expiresAt) {
        return this.result(
          failure(
            pendingPlan.steps,
            pendingPlan.index,
            pendingPlan.completed,
            'confirmation_expired',
            pendingPlan.description,
          ),
        )
      }

      const capability = this.registry.get(
        pendingPlan.steps[pendingPlan.index]!.capability,
      )!
      if (
        capability.policy?.userInteraction === 'required' &&
        approval !== 'ui' &&
        approval !== 'external'
      ) {
        return this.result(
          failure(
            pendingPlan.steps,
            pendingPlan.index,
            pendingPlan.completed,
            'invalid_confirmation',
            pendingPlan.description,
          ),
        )
      }

      if (signal?.aborted)
        return this.result(
          failure(
            pendingPlan.steps,
            pendingPlan.index,
            pendingPlan.completed,
            'cancelled',
            pendingPlan.description,
          ),
        )

      try {
        const currentEnvelope = this.contextEnvelope()
        const currentPrincipal = this.principal()
        const contextChangedSinceConfirmation =
          snapshot(currentEnvelope.data) !== pendingPlan.context ||
          currentEnvelope.revision !== pendingPlan.contextRevision ||
          snapshot(currentPrincipal) !== pendingPlan.principal

        if (contextChangedSinceConfirmation) {
          return this.result(
            failure(
              pendingPlan.steps,
              pendingPlan.index,
              pendingPlan.completed,
              'stale',
              pendingPlan.description,
            ),
          )
        }
      } catch {
        return this.result(
          failure(
            pendingPlan.steps,
            pendingPlan.index,
            pendingPlan.completed,
            'stale',
            pendingPlan.description,
          ),
        )
      }

      return this.result(
        await this.run(
          pendingPlan.steps,
          pendingPlan.index,
          pendingPlan.completed,
          pendingPlan.description,
          signal,
          true,
        ),
      )
    } finally {
      this.busy = false
    }
  }

  reject(): RuntimeStatus {
    const cannotReject = this.busy || !this.pending
    if (cannotReject) throw new Error('no pending plan')

    const { steps, index, completed, description } = this.pending!
    this.pending = undefined

    return this.result(rejection(steps, index, completed, description))
  }

  private async run(
    steps: Step[],
    startIndex: number,
    completed: CompletedStep[],
    description?: string,
    signal?: AbortSignal,
    confirmed = false,
  ): Promise<RuntimeStatus> {
    for (let index = startIndex; index < steps.length; index++) {
      const step = steps[index]!
      const capability = this.registry.get(step.capability)!

      if (signal?.aborted)
        return failure(steps, index, completed, 'cancelled', description)

      let argumentsToExecute: unknown

      try {
        argumentsToExecute = await parseStepArguments(capability, step)
      } catch {
        return failure(steps, index, completed, 'invalid_args', description)
      }

      let contextEnvelope: ContextEnvelope
      let principal: Principal
      try {
        contextEnvelope = this.contextEnvelope()
        principal = this.principal()
      } catch {
        return failure(steps, index, completed, 'stale', description)
      }

      const check = await checkStep(
        capability,
        argumentsToExecute,
        this.options.getContext,
        () => {
          this.emit({ type: 'step_check', index, capability: step.capability })
        },
        contextEnvelope,
        principal,
      )

      const { reason: checkFailureReason } = check
      if (checkFailureReason)
        return failure(steps, index, completed, checkFailureReason, description)

      if (signal?.aborted)
        return failure(steps, index, completed, 'cancelled', description)

      const confirmationPolicy =
        capability.policy?.confirmation ?? capability.confirmation
      const requiresConfirmation = !confirmed && confirmationPolicy !== 'none'

      if (requiresConfirmation) {
        let preview: unknown
        try {
          preview = capability.preview
            ? safeData(
                await capability.preview(
                  safeData(argumentsToExecute),
                  contextEnvelope,
                  principal,
                ),
              )
            : {
                capability: step.capability,
                effect: capability.effect,
                risk: capability.risk ?? 'medium',
              }
        } catch {
          return failure(steps, index, completed, 'check_error', description)
        }

        const previewToken = traceId()
        const expiresAt =
          this.now() + (this.options.confirmationTtlMs ?? DEFAULT_CONFIRMATION_TTL_MS)
        this.emit({ type: 'confirmation_required', index, capability: step.capability })
        this.pending = {
          steps,
          index,
          completed,
          context: snapshot(contextEnvelope.data),
          contextRevision: contextEnvelope.revision,
          principal: snapshot(principal),
          previewToken,
          expiresAt,
          description,
        }
        return confirmation(steps, index, completed, capability.effect, description, {
          preview,
          previewToken,
          expiresAt,
        })
      }

      confirmed = false

      let executionResult: unknown
      try {
        this.emit({ type: 'step_execute', index, capability: step.capability })
        executionResult = await capability.execute(argumentsToExecute)
      } catch {
        return failure(steps, index, completed, 'execution_error', description)
      }

      if (capability.resultSchema !== undefined) {
        let publicExecutionResult: unknown
        try {
          publicExecutionResult = safeData(
            await parseSchema(capability.resultSchema, executionResult),
          )
        } catch {
          return failure(steps, index, completed, 'invalid_result', description)
        }

        completed = [...completed, { index, step, result: publicExecutionResult }]
      }

      if (capability.resultSchema === undefined) {
        completed = [...completed, { index, step }]
      }
    }

    return completedResult(completed, description)
  }
}
