import type { Capability, CompletedStep, FailedStep, PlanRequest, RuntimeEvent, RuntimeOptions, RuntimeStatus, Step } from '../types/index.js'
import { createRegistry } from '../registry/index.js'
import { parseProposal } from '../validation/proposal.js'
import { publicStatus, safeData, snapshot } from '../validation/safe-data.js'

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
      return this.result({ status: 'invalid_plan', completed: [], unattempted: [] })
    }
    this.busy = true
    try {
      if (signal?.aborted) return this.result({ status: 'cancelled', completed: [], unattempted: [] })
      let raw: unknown
      let context: unknown
      let initialContext: string
      try {
        context = safeData(this.options.getContext())
        initialContext = JSON.stringify(context)
      } catch {
        return this.result({ status: 'context_error', completed: [], unattempted: [] })
      }
      this.emit({ type: 'planning_start', capabilityCount: this.guidance.length })
      try {
        raw = await this.options.planner.propose({
          instruction,
          capabilities: this.guidance.map(({ name, description, parameters }) => ({
            name, description, ...(parameters === undefined ? {} : { parameters: safeData(parameters) }),
          })),
          context,
          signal,
        })
      } catch {
        return this.result({ status: 'planner_error', completed: [], unattempted: [] })
      } finally {
        this.emit({ type: 'planning_end', capabilityCount: this.guidance.length })
      }
      if (signal?.aborted) return this.result({ status: 'cancelled', completed: [], unattempted: [] })
      let currentContext: string
      try {
        currentContext = snapshot(this.options.getContext())
      } catch {
        return this.result({ status: 'context_error', completed: [], unattempted: [] })
      }
      if (currentContext !== initialContext) {
        return this.result({ status: 'stale_planning', completed: [], unattempted: [] })
      }
      let steps: Step[]
      try {
        steps = parseProposal(raw, this.registry)
      } catch {
        return this.result({ status: 'invalid_plan', completed: [], unattempted: [] })
      }
      if (steps.length === 0) return this.result({ status: 'no_changes', completed: [], unattempted: [] })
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
      if (signal?.aborted) return this.result(this.failure(pending.steps, pending.index, pending.completed, 'cancelled'))
      try {
        if (snapshot(this.options.getContext()) !== pending.context) {
          return this.result(this.failure(pending.steps, pending.index, pending.completed, 'stale'))
        }
      } catch {
        return this.result(this.failure(pending.steps, pending.index, pending.completed, 'stale'))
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
    return this.result({
      status: 'rejected', completed, declined: { index, step: steps[index]! },
      unattempted: steps.slice(index),
    })
  }

  private failure(steps: Step[], index: number, completed: CompletedStep[], reason: FailedStep['reason']): RuntimeStatus {
    return {
      status: 'failed', completed,
      failed: { index, step: steps[index]!, reason, outcomeUnknown: reason === 'execution_error' },
      unattempted: steps.slice(index + 1),
    }
  }

  private async run(steps: Step[], start: number, completed: CompletedStep[], signal?: AbortSignal, confirmed = false): Promise<RuntimeStatus> {
    for (let index = start; index < steps.length; index++) {
      const step = steps[index]!
      const capability = this.registry.get(step.capability)!
      if (signal?.aborted) return this.failure(steps, index, completed, 'cancelled')
      let args: unknown
      try {
        args = safeData(capability.schema.parse(safeData(step.args)))
        if (JSON.stringify(args) !== JSON.stringify(step.args)) {
          return this.failure(steps, index, completed, 'invalid_args')
        }
      } catch {
        return this.failure(steps, index, completed, 'invalid_args')
      }
      let context: string
      try {
        this.emit({ type: 'step_check', index, capability: step.capability })
        context = snapshot(this.options.getContext())
        // Host checks may be asynchronous or mutate their inputs; keep executed args separate.
        if (capability.available && await capability.available(safeData(args)) !== true) {
          return this.failure(steps, index, completed, 'unavailable')
        }
        if (capability.authorize && await capability.authorize(safeData(args)) !== true) {
          return this.failure(steps, index, completed, 'denied')
        }
        if (snapshot(this.options.getContext()) !== context) {
          return this.failure(steps, index, completed, 'stale')
        }
      } catch {
        return this.failure(steps, index, completed, 'check_error')
      }
      if (signal?.aborted) return this.failure(steps, index, completed, 'cancelled')
      if (!confirmed && capability.confirmation !== 'none') {
        this.emit({ type: 'confirmation_required', index, capability: step.capability })
        this.pending = { steps, index, completed, context }
        return {
          status: 'pending', completed, pending: { index, step }, effect: capability.effect,
          plan: steps.slice(), unattempted: steps.slice(index),
        }
      }
      confirmed = false
      try {
        this.emit({ type: 'step_execute', index, capability: step.capability })
        await capability.execute(args)
      } catch {
        return this.failure(steps, index, completed, 'execution_error')
      }
      completed.push({ index, step })
    }
    return { status: 'completed', completed, unattempted: [] }
  }
}
