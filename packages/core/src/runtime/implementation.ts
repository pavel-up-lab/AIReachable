import type {
  Capability,
  CompletedStep,
  PlanRequest,
  RequestOptions,
  RuntimeEvent,
  RuntimeOptions,
  RuntimeStatus,
  Step,
} from '../types/index.js'
import { createRegistry } from '../registry/index.js'
import { parseProposal } from '../validation/proposal.js'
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

const encoder = new TextEncoder()

const MAX_INSTRUCTION_BYTES = 4096
const FIRST_STEP_INDEX = 0

type PendingPlan = {
  steps: Step[]
  index: number
  completed: CompletedStep[]
  context: string
  description?: string
}

export class CapabilityRuntime {
  private readonly registry: Map<string, Capability<unknown>>
  private readonly guidance: PlanRequest['capabilities']
  private pending?: PendingPlan
  private busy = false

  constructor(private readonly options: RuntimeOptions) {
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
      } catch {
        return this.result(emptyResult('invalid_plan'))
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
      } catch {
        return this.result(emptyResult('invalid_plan'))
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

  /** Expose only inert planner guidance and context to an explicitly trusted host. */
  describe(): Pick<PlanRequest, 'capabilities' | 'context'> {
    return {
      capabilities: plannerCapabilities(this.guidance),
      context: safeData(this.options.getContext()),
    }
  }

  async confirm(signal?: AbortSignal): Promise<RuntimeStatus> {
    const cannotResume = this.busy || !this.pending
    if (cannotResume) throw new Error('no resumable plan')

    this.busy = true
    const pendingPlan = this.pending!
    this.pending = undefined

    try {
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
        const contextChangedSinceConfirmation =
          snapshot(this.options.getContext()) !== pendingPlan.context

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
        argumentsToExecute = parseStepArguments(capability, step)
      } catch {
        return failure(steps, index, completed, 'invalid_args', description)
      }

      const check = await checkStep(
        capability,
        argumentsToExecute,
        this.options.getContext,
        () => {
          this.emit({ type: 'step_check', index, capability: step.capability })
        },
      )

      const { reason: checkFailureReason } = check
      if (checkFailureReason)
        return failure(steps, index, completed, checkFailureReason, description)

      if (signal?.aborted)
        return failure(steps, index, completed, 'cancelled', description)

      const requiresConfirmation = !confirmed && capability.confirmation !== 'none'

      if (requiresConfirmation) {
        this.emit({ type: 'confirmation_required', index, capability: step.capability })
        this.pending = { steps, index, completed, context: check.context, description }
        return confirmation(steps, index, completed, capability.effect, description)
      }

      confirmed = false

      try {
        this.emit({ type: 'step_execute', index, capability: step.capability })
        await capability.execute(argumentsToExecute)
      } catch {
        return failure(steps, index, completed, 'execution_error', description)
      }

      completed = [...completed, { index, step }]
    }

    return completedResult(completed, description)
  }
}
