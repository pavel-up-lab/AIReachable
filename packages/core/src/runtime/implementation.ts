import type { Capability, CompletedStep, PlanRequest, RuntimeEvent, RuntimeOptions, RuntimeStatus, Step } from '../types/index.js'
import { createRegistry } from '../registry/index.js'
import { parseProposal } from '../validation/proposal.js'
import { publicStatus, safeData, snapshot } from '../validation/safe-data.js'
import {
  completedResult, confirmation, emptyResult, failure, parseStepArguments, plannerCapabilities, rejection,
} from './plan.js'
import { checkStep } from './checks.js'

const encoder = new TextEncoder()

export class CapabilityRuntime {
  private readonly registry: Map<string, Capability<unknown>>
  private readonly guidance: PlanRequest['capabilities']
  private pending?: { steps: Step[]; index: number; completed: CompletedStep[]; context: string }
  private busy = false

  constructor(private readonly options: RuntimeOptions) {
    const { registry, guidance } = createRegistry(options.capabilities)
    this.registry = registry
    this.guidance = guidance
  }

  private emit(event: RuntimeEvent): void {
    try { this.options.onEvent?.(event) } catch { /* diagnostics must not affect host actions */ }
  }

  private result(status: RuntimeStatus): RuntimeStatus {
    const result = publicStatus(status)
    this.emit({ type: 'result', status: result.status, completedCount: result.completed.length })
    return result
  }

  async request(instruction: string, signal?: AbortSignal): Promise<RuntimeStatus> {
    if (this.busy || this.pending) throw new Error('runtime busy: resolve or reject pending plan first')
    if (typeof instruction !== 'string' || !instruction.trim() || encoder.encode(instruction).length > 4096) {
      return this.result(emptyResult('invalid_plan'))
    }
    this.busy = true
    try {
      if (signal?.aborted) return this.result(emptyResult('cancelled'))
      let raw: unknown
      let context: unknown
      let initialContext: string
      try {
        context = safeData(this.options.getContext())
        initialContext = JSON.stringify(context)
      } catch {
        return this.result(emptyResult('context_error'))
      }
      this.emit({ type: 'planning_start', capabilityCount: this.guidance.length })
      try {
        raw = await this.options.planner.propose({
          instruction,
          capabilities: plannerCapabilities(this.guidance),
          context,
          signal,
        })
      } catch {
        return this.result(emptyResult('planner_error'))
      } finally {
        this.emit({ type: 'planning_end', capabilityCount: this.guidance.length })
      }
      if (signal?.aborted) return this.result(emptyResult('cancelled'))
      let currentContext: string
      try {
        currentContext = snapshot(this.options.getContext())
      } catch {
        return this.result(emptyResult('context_error'))
      }
      if (currentContext !== initialContext) {
        return this.result(emptyResult('stale_planning'))
      }
      let steps: Step[]
      try {
        steps = parseProposal(raw, this.registry)
      } catch {
        return this.result(emptyResult('invalid_plan'))
      }
      if (steps.length === 0) return this.result(emptyResult('no_changes'))
      return this.result(await this.run(steps, 0, [], signal))
    } finally {
      this.busy = false
    }
  }

  async confirm(signal?: AbortSignal): Promise<RuntimeStatus> {
    if (this.busy || !this.pending) throw new Error('no resumable plan')
    this.busy = true
    const pending = this.pending
    this.pending = undefined
    try {
      if (signal?.aborted) return this.result(failure(pending.steps, pending.index, pending.completed, 'cancelled'))
      try {
        if (snapshot(this.options.getContext()) !== pending.context) {
          return this.result(failure(pending.steps, pending.index, pending.completed, 'stale'))
        }
      } catch {
        return this.result(failure(pending.steps, pending.index, pending.completed, 'stale'))
      }
      return this.result(await this.run(pending.steps, pending.index, pending.completed, signal, true))
    } finally {
      this.busy = false
    }
  }

  reject(): RuntimeStatus {
    if (this.busy || !this.pending) throw new Error('no pending plan')
    const { steps, index, completed } = this.pending
    this.pending = undefined
    return this.result(rejection(steps, index, completed))
  }

  private async run(steps: Step[], start: number, completed: CompletedStep[], signal?: AbortSignal, confirmed = false): Promise<RuntimeStatus> {
    for (let index = start; index < steps.length; index++) {
      const step = steps[index]!
      const capability = this.registry.get(step.capability)!
      if (signal?.aborted) return failure(steps, index, completed, 'cancelled')
      let args: unknown
      try {
        args = parseStepArguments(capability, step)
      } catch {
        return failure(steps, index, completed, 'invalid_args')
      }
      const check = await checkStep(capability, args, this.options.getContext, () => {
        this.emit({ type: 'step_check', index, capability: step.capability })
      })
      if (check.reason) return failure(steps, index, completed, check.reason)
      if (signal?.aborted) return failure(steps, index, completed, 'cancelled')
      if (!confirmed && capability.confirmation !== 'none') {
        this.emit({ type: 'confirmation_required', index, capability: step.capability })
        this.pending = { steps, index, completed, context: check.context }
        return confirmation(steps, index, completed, capability.effect)
      }
      confirmed = false
      try {
        this.emit({ type: 'step_execute', index, capability: step.capability })
        await capability.execute(args)
      } catch {
        return failure(steps, index, completed, 'execution_error')
      }
      completed = [...completed, { index, step }]
    }
    return completedResult(completed)
  }
}
