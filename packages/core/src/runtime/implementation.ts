import type {
  Capability,
  CompletedStep,
  PlanRequest,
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

  async request(instruction: string, signal?: AbortSignal): Promise<RuntimeStatus> {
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
      if (signal?.aborted) return this.result(emptyResult('cancelled'))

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
          signal,
        })
      } catch {
        return this.result(emptyResult('planner_error'))
      } finally {
        this.emit({ type: 'planning_end', capabilityCount: this.guidance.length })
      }

      if (signal?.aborted) return this.result(emptyResult('cancelled'))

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

      let steps: Step[]

      try {
        steps = parseProposal(proposal, this.registry)
      } catch {
        return this.result(emptyResult('invalid_plan'))
      }

      const hasNoSteps = steps.length === 0
      if (hasNoSteps) return this.result(emptyResult('no_changes'))

      return this.result(await this.run(steps, FIRST_STEP_INDEX, [], signal))
    } finally {
      this.busy = false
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
            ),
          )
        }
      } catch {
        return this.result(
          failure(pendingPlan.steps, pendingPlan.index, pendingPlan.completed, 'stale'),
        )
      }

      return this.result(
        await this.run(
          pendingPlan.steps,
          pendingPlan.index,
          pendingPlan.completed,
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

    const { steps, index, completed } = this.pending!
    this.pending = undefined

    return this.result(rejection(steps, index, completed))
  }

  private async run(
    steps: Step[],
    startIndex: number,
    completed: CompletedStep[],
    signal?: AbortSignal,
    confirmed = false,
  ): Promise<RuntimeStatus> {
    for (let index = startIndex; index < steps.length; index++) {
      const step = steps[index]!
      const capability = this.registry.get(step.capability)!

      if (signal?.aborted) return failure(steps, index, completed, 'cancelled')

      let argumentsToExecute: unknown

      try {
        argumentsToExecute = parseStepArguments(capability, step)
      } catch {
        return failure(steps, index, completed, 'invalid_args')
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
        return failure(steps, index, completed, checkFailureReason)

      if (signal?.aborted) return failure(steps, index, completed, 'cancelled')

      const requiresConfirmation = !confirmed && capability.confirmation !== 'none'

      if (requiresConfirmation) {
        this.emit({ type: 'confirmation_required', index, capability: step.capability })
        this.pending = { steps, index, completed, context: check.context }
        return confirmation(steps, index, completed, capability.effect)
      }

      confirmed = false

      try {
        this.emit({ type: 'step_execute', index, capability: step.capability })
        await capability.execute(argumentsToExecute)
      } catch {
        return failure(steps, index, completed, 'execution_error')
      }

      completed = [...completed, { index, step }]
    }

    return completedResult(completed)
  }
}
