export type PlanRequest = {
  instruction: string
  capabilities: { name: string; description: string; parameters?: unknown }[]
  context: unknown
  signal?: AbortSignal
}

export type Planner = { propose(request: PlanRequest): Promise<unknown> }

export type Capability<T = unknown> = {
  name: string
  description: string
  parameters?: unknown
  schema: { parse(input: unknown): T }
  execute(args: T): Promise<unknown> | unknown
  /** Whether the action can run in the current UI state; checked before each invocation. */
  available?(args: T): boolean | Promise<boolean>
  /** Host-owned permission check; checked before each invocation and again after confirmation. */
  authorize?(args: T): boolean | Promise<boolean>
  effect: 'local' | 'backend' | 'unknown'
  confirmation?: 'required' | 'none'
}

export type Step = { capability: string; args: unknown }
export type CompletedStep = { step: Step; index: number }
export type FailedStep = {
  step: Step
  index: number
  reason: 'invalid_args' | 'unavailable' | 'denied' | 'stale' | 'cancelled' | 'execution_error' | 'check_error'
  /** Execution errors can occur after an external side effect; the outcome is not known. */
  outcomeUnknown: boolean
}
type Progress = { completed: CompletedStep[]; unattempted: Step[] }
export type RuntimeStatus =
  | ({ status: 'completed' } & Progress)
  | { status: 'no_changes'; completed: []; unattempted: [] }
  | ({ status: 'pending'; pending: CompletedStep; effect: Capability['effect']; plan: Step[] } & Progress)
  | ({ status: 'failed'; failed: FailedStep } & Progress)
  | ({ status: 'rejected'; declined: CompletedStep } & Progress)
  | { status: 'invalid_plan' | 'planner_error' | 'context_error' | 'stale_planning' | 'cancelled'; completed: []; unattempted: [] }

export type RuntimeOptions = {
  planner: Planner
  capabilities: Capability<unknown>[]
  getContext(): unknown
}

const MAX_BYTES = 64 * 1024
const MAX_CAPABILITIES = 64
const MAX_GUIDANCE_BYTES = 32 * 1024
const MAX_STEPS = 16
const MAX_DEPTH = 32
const encoder = new TextEncoder()
const forbidden = new Set(['__proto__', 'prototype', 'constructor'])
const own = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key)

/** Copy only inert JSON-shaped data, refusing accessors, cycles, exotic prototypes and dangerous keys. */
function safeData(value: unknown, seen = new Set<object>(), depth = 0, budget = { nodes: 0 }): unknown {
  if (depth > MAX_DEPTH) throw new Error('depth limit')
  if (++budget.nodes > MAX_BYTES) throw new Error('payload limit')
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'object') throw new Error('non-data value')
  if (seen.has(value)) throw new Error('cyclic data')
  if (Array.isArray(value) && value.length > MAX_BYTES) throw new Error('payload limit')
  const proto = Object.getPrototypeOf(value)
  if (Array.isArray(value) ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) {
    throw new Error('non-plain data')
  }
  seen.add(value)
  const copy: Record<string, unknown> | unknown[] = Array.isArray(value) ? [] : Object.create(null)
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || forbidden.has(key)) throw new Error('unsafe key')
    if (Array.isArray(value) && key === 'length') continue
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !own(descriptor, 'value')) throw new Error('accessor data')
    if (Array.isArray(copy)) {
      if (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= (value as unknown[]).length) throw new Error('array property')
      copy[Number(key)] = safeData(descriptor.value, seen, depth + 1, budget)
    } else {
      copy[key] = safeData(descriptor.value, seen, depth + 1, budget)
    }
  }
  if (Array.isArray(value) && Object.keys(value).length !== value.length) throw new Error('sparse array')
  seen.delete(value)
  if (encoder.encode(JSON.stringify(copy)).length > MAX_BYTES) throw new Error('payload limit')
  return copy
}

function parseProposal(raw: unknown, registry: Map<string, Capability<unknown>>): Step[] {
  const proposal = safeData(raw)
  if (!proposal || Array.isArray(proposal) || typeof proposal !== 'object' ||
      Object.keys(proposal).length !== 1 || !own(proposal, 'steps')) throw new Error('invalid proposal')
  const steps = (proposal as { steps: unknown }).steps
  if (!Array.isArray(steps) || steps.length > MAX_STEPS) throw new Error('invalid steps')
  return steps.map((step) => {
    if (!step || Array.isArray(step) || typeof step !== 'object' ||
        Object.keys(step).length !== 2 || !own(step, 'capability') || !own(step, 'args')) {
      throw new Error('invalid step')
    }
    const { capability, args } = step as Step
    if (typeof capability !== 'string' || !registry.has(capability)) throw new Error('unknown capability')
    return { capability, args }
  })
}

function snapshot(value: unknown): string {
  return JSON.stringify(safeData(value))
}

function publicStatus(status: RuntimeStatus): RuntimeStatus {
  // Internal steps contain only validated inert data; detach every nested reference from the pending plan.
  return JSON.parse(JSON.stringify(status)) as RuntimeStatus
}

export class CapabilityRuntime {
  private readonly registry = new Map<string, Capability<unknown>>()
  private readonly guidance: PlanRequest['capabilities']
  private pending?: { steps: Step[]; index: number; completed: CompletedStep[]; context: string }
  private busy = false

  constructor(private readonly options: RuntimeOptions) {
    if (options.capabilities.length > MAX_CAPABILITIES) throw new Error('capability registry limit')
    const guidance: PlanRequest['capabilities'] = []
    for (const capability of options.capabilities) {
      if (!/^[a-zA-Z][a-zA-Z0-9._-]{0,127}$/.test(capability.name) ||
          capability.name.split('.').some((part) => forbidden.has(part)) ||
          this.registry.has(capability.name) ||
           typeof capability.description !== 'string' || !capability.description.trim() ||
           !['local', 'backend', 'unknown'].includes(capability.effect) ||
           (capability.authorize !== undefined && typeof capability.authorize !== 'function') ||
           (capability.confirmation !== undefined && !['required', 'none'].includes(capability.confirmation))) {
        throw new Error('invalid capability declaration')
      }
      guidance.push({
        name: capability.name, description: capability.description,
        ...(capability.parameters === undefined ? {} : { parameters: safeData(capability.parameters) }),
      })
      if (encoder.encode(JSON.stringify(guidance)).length > MAX_GUIDANCE_BYTES) {
        throw new Error('capability guidance limit')
      }
      this.registry.set(capability.name, capability)
    }
    this.guidance = guidance
  }

  async request(instruction: string, signal?: AbortSignal): Promise<RuntimeStatus> {
    if (this.busy || this.pending) throw new Error('runtime busy: resolve or reject pending plan first')
    if (typeof instruction !== 'string' || !instruction.trim() || encoder.encode(instruction).length > 4096) {
      return { status: 'invalid_plan', completed: [], unattempted: [] }
    }
    this.busy = true
    try {
      if (signal?.aborted) return { status: 'cancelled', completed: [], unattempted: [] }
      let raw: unknown
      let context: unknown
      let initialContext: string
      try {
        context = safeData(this.options.getContext())
        initialContext = JSON.stringify(context)
      } catch {
        return { status: 'context_error', completed: [], unattempted: [] }
      }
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
        return { status: 'planner_error', completed: [], unattempted: [] }
      }
      if (signal?.aborted) return { status: 'cancelled', completed: [], unattempted: [] }
      let currentContext: string
      try {
        currentContext = snapshot(this.options.getContext())
      } catch {
        return { status: 'context_error', completed: [], unattempted: [] }
      }
      if (currentContext !== initialContext) {
        return { status: 'stale_planning', completed: [], unattempted: [] }
      }
      let steps: Step[]
      try {
        steps = parseProposal(raw, this.registry)
      } catch {
        return { status: 'invalid_plan', completed: [], unattempted: [] }
      }
      if (steps.length === 0) return { status: 'no_changes', completed: [], unattempted: [] }
      return publicStatus(await this.run(steps, 0, [], signal))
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
      if (signal?.aborted) return this.failure(pending.steps, pending.index, pending.completed, 'cancelled')
      try {
        if (snapshot(this.options.getContext()) !== pending.context) {
          return this.failure(pending.steps, pending.index, pending.completed, 'stale')
        }
      } catch {
        return this.failure(pending.steps, pending.index, pending.completed, 'stale')
      }
      return publicStatus(await this.run(pending.steps, pending.index, pending.completed, signal, true))
    } finally {
      this.busy = false
    }
  }

  reject(): RuntimeStatus {
    if (this.busy || !this.pending) throw new Error('no pending plan')
    const { steps, index, completed } = this.pending
    this.pending = undefined
    return publicStatus({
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
        this.pending = { steps, index, completed, context }
        return {
          status: 'pending', completed, pending: { index, step }, effect: capability.effect,
          plan: steps.slice(), unattempted: steps.slice(index),
        }
      }
      confirmed = false
      try {
        await capability.execute(args)
      } catch {
        return this.failure(steps, index, completed, 'execution_error')
      }
      completed.push({ index, step })
    }
    return { status: 'completed', completed, unattempted: [] }
  }
}
