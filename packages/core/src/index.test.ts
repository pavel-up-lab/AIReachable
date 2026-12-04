import { describe, expect, it, vi } from 'vitest'
import { CapabilityRuntime, type Capability, type Planner } from './index.js'

const schema = {
  parse(input: unknown): { id: string } {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        typeof (input as { id?: unknown }).id !== 'string' ||
        Object.keys(input).length !== 1) throw new Error('invalid id')
    return { id: (input as { id: string }).id }
  },
}

function setup(steps: unknown, capabilities?: Capability<unknown>[]) {
  const propose = vi.fn(async () => ({ steps }))
  const planner: Planner = { propose }
  const execute = vi.fn()
  const cap: Capability<{ id: string }> = {
    name: 'open', description: 'Open project', schema, execute,
    effect: 'local', confirmation: 'none',
  }
  const state = { screen: 'list' }
  const getContext = vi.fn(() => ({ ...state }))
  const runtime = new CapabilityRuntime({
    planner, getContext, capabilities: capabilities ?? [cap],
  })
  return { runtime, propose, execute, getContext, state, cap }
}

describe('capability runtime', () => {
  it('treats an explicit empty proposal as no changes without executing', async () => {
    const { runtime, execute, propose } = setup([])
    expect(await runtime.request('unsupported')).toEqual({
      status: 'no_changes', completed: [], unattempted: [],
    })
    expect(propose).toHaveBeenCalledOnce()
    expect(execute).not.toHaveBeenCalled()
    expect(() => runtime.reject()).toThrow('no pending plan')
    expect(await runtime.request('still unsupported')).toMatchObject({ status: 'no_changes' })
  })

  it('passes only global model guidance and live context; checks each step independently', async () => {
    const calls: string[] = []
    let screen = 'list'
    const open: Capability<{ id: string }> = {
      name: 'open', description: 'Go to project', parameters: { kind: 'project id' },
      schema, effect: 'local', confirmation: 'none',
      available: () => screen === 'list',
      execute: ({ id }) => { calls.push(`open:${id}`); screen = 'details' },
    }
    const edit: Capability<{ id: string }> = {
      name: 'edit', description: 'Edit draft', schema, effect: 'local', confirmation: 'none',
      available: () => screen === 'details',
      execute: ({ id }) => { calls.push(`edit:${id}`) },
    }
    const propose = vi.fn(async (_request: unknown) => ({ steps: [
      { capability: 'open', args: { id: 'a' } },
      { capability: 'edit', args: { id: 'a' } },
    ] }))
    const runtime = new CapabilityRuntime({
      planner: { propose }, capabilities: [open, edit], getContext: () => ({ screen }),
    })
    expect(await runtime.request('edit a')).toMatchObject({ status: 'completed', unattempted: [] })
    expect(calls).toEqual(['open:a', 'edit:a'])
    expect(propose.mock.calls[0]?.[0]).toMatchObject({
      context: { screen: 'list' },
      capabilities: [
        { name: 'open', description: 'Go to project', parameters: { kind: 'project id' } },
        { name: 'edit', description: 'Edit draft' },
      ],
    })
    expect((propose.mock.calls[0]?.[0] as { capabilities: unknown[] }).capabilities[0]).not.toHaveProperty('execute')
  })

  it('defaults to confirmation for local and backend effects; confirms only with a fresh check', async () => {
    const { cap, state } = setup([])
    const execute = vi.fn()
    const available = vi.fn(() => true)
    const runtime = setup([
      { capability: 'open', args: { id: '1' } },
      { capability: 'save', args: { id: '1' } },
    ], [cap, { name: 'save', description: 'Persist', schema, execute, available, effect: 'backend' }]).runtime
    const first = await runtime.request('save')
    expect(first).toMatchObject({ status: 'pending', pending: { index: 1 }, effect: 'backend' })
    expect(execute).not.toHaveBeenCalled()
    const second = await runtime.confirm()
    expect(second).toMatchObject({ status: 'completed', completed: [{ index: 0 }, { index: 1 }] })
    expect(available).toHaveBeenCalledTimes(2)
    expect(execute).toHaveBeenCalledTimes(1)

    const local = setup([{ capability: 'local', args: { id: 'x' } }], [{
      name: 'local', description: 'Local but gated', schema, execute: vi.fn(), effect: 'local',
    }])
    expect(await local.runtime.request('local')).toMatchObject({ status: 'pending' })
    local.state.screen = 'changed'
    expect(await local.runtime.confirm()).toMatchObject({ status: 'failed', failed: { reason: 'stale' } })
    expect(state.screen).toBe('list')
  })

  it('rejects pending plans and refuses another request until resolved', async () => {
    const { runtime, execute } = setup([{ capability: 'open', args: { id: 'a' } }], [{
      name: 'open', description: 'Open', schema, effect: 'unknown', execute: vi.fn(),
    }])
    expect(await runtime.request('open')).toMatchObject({ status: 'pending' })
    await expect(runtime.request('another')).rejects.toThrow('busy')
    expect(runtime.reject()).toMatchObject({
      status: 'rejected', declined: { index: 0 }, unattempted: [{ capability: 'open' }],
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('stops after execution failure, reporting uncertain failed effect and untouched remainder', async () => {
    const { cap } = setup([])
    const fail = vi.fn(() => { throw new Error('server timeout') })
    const later = vi.fn()
    const runtime = setup([
      { capability: 'open', args: { id: '1' } },
      { capability: 'fail', args: { id: '1' } },
      { capability: 'later', args: { id: '1' } },
    ], [cap, { name: 'fail', description: 'Fail', schema, effect: 'backend', confirmation: 'none', execute: fail },
      { name: 'later', description: 'Later', schema, effect: 'local', confirmation: 'none', execute: later }]).runtime
    const result = await runtime.request('do all')
    expect(result).toMatchObject({
      status: 'failed', completed: [{ index: 0 }],
      failed: { index: 1, reason: 'execution_error', outcomeUnknown: true },
      unattempted: [{ capability: 'later' }],
    })
    expect(later).not.toHaveBeenCalled()
  })

  it.each([
    [{ capability: 'notRegistered', args: {} }],
    [{ capability: 'open', args: { id: '1' }, execute: 'evil' }],
    [{ capability: 'open', args: { id: '1', constructor: {} } }],
    [{ capability: 'open', args: Object.defineProperty({}, '__proto__', { value: 'bad', enumerable: true }) }],
    [{ capability: 'open', args: { id: '1', nested: { prototype: {} } } }],
    [{ capability: 'open', args: { get id() { throw new Error('must not read') } } }],
    [{ capability: 'open', args: { id: () => '1' } }],
    [{ capability: 'open', args: { id: 'x'.repeat(70_000) } }],
  ])('refuses unsafe proposal before executing', async (step) => {
    const { runtime, execute } = setup([step])
    expect(await runtime.request('do it')).toMatchObject({ status: 'invalid_plan' })
    expect(execute).not.toHaveBeenCalled()
  })

  it('bounds steps and validates parsed args before invocation', async () => {
    const { runtime, execute } = setup(Array.from({ length: 17 }, () => ({ capability: 'open', args: { id: '1' } })))
    expect(await runtime.request('all')).toMatchObject({ status: 'invalid_plan' })
    expect(execute).not.toHaveBeenCalled()
    const invalid = setup([{ capability: 'open', args: { wrong: 'value' } }])
    expect(await invalid.runtime.request('bad')).toMatchObject({
      status: 'failed', failed: { reason: 'invalid_args' },
    })
    expect(invalid.execute).not.toHaveBeenCalled()
  })

  it('rejects malformed envelopes, oversized context, and unsafe schema output', async () => {
    const { cap } = setup([])
    const execute = vi.fn()
    const planner = { propose: vi.fn(async () => ({ steps: [], extra: 'unexpected' })) }
    const malformed = new CapabilityRuntime({
      planner, capabilities: [cap], getContext: () => ({}),
    })
    expect(await malformed.request('anything')).toMatchObject({ status: 'invalid_plan' })
    const oversized = new CapabilityRuntime({
      planner, capabilities: [cap], getContext: () => ({ secret: 'x'.repeat(70_000) }),
    })
    expect(await oversized.request('anything')).toMatchObject({ status: 'planner_error' })
    expect(planner.propose).toHaveBeenCalledTimes(1)
    const untrustedParsed = setup([{ capability: 'open', args: { id: '1' } }], [{
      ...cap, schema: { parse: () => Object.defineProperty({}, 'constructor', { value: 1, enumerable: true }) },
      execute,
    }]).runtime
    expect(await untrustedParsed.request('open')).toMatchObject({
      status: 'failed', failed: { reason: 'invalid_args' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('rechecks availability after confirmation and stops on unavailable steps', async () => {
    let allowed = true
    const execute = vi.fn()
    const { runtime } = setup([{ capability: 'save', args: { id: '1' } }], [{
      name: 'save', description: 'Save', schema, effect: 'backend',
      available: () => allowed, execute,
    }])
    expect(await runtime.request('save')).toMatchObject({ status: 'pending' })
    allowed = false
    expect(await runtime.confirm()).toMatchObject({ status: 'failed', failed: { reason: 'unavailable' } })
    expect(execute).not.toHaveBeenCalled()
  })

  it.each(['none', 'required'] as const)('stops %s capability when async availability changes context', async (confirmation) => {
    const state = { revision: 1 }
    let changeOnCheck = false
    const execute = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: { propose: async () => ({ steps: [{ capability: 'save', args: { id: '1' } }] }) },
      getContext: () => ({ ...state }),
      capabilities: [{
        name: 'save', description: 'Save', schema, effect: 'backend', confirmation,
        available: async () => {
          if (changeOnCheck) state.revision++
          return true
        },
        execute,
      }],
    })
    if (confirmation === 'required') {
      expect(await runtime.request('save')).toMatchObject({ status: 'pending' })
      changeOnCheck = true
      expect(await runtime.confirm()).toMatchObject({ status: 'failed', failed: { reason: 'stale' } })
    } else {
      changeOnCheck = true
      expect(await runtime.request('save')).toMatchObject({ status: 'failed', failed: { reason: 'stale' } })
    }
    expect(execute).not.toHaveBeenCalled()
  })

  it('rejects transformed schema args before confirmation or execution', async () => {
    const execute = vi.fn()
    const runtime = setup([{ capability: 'save', args: { id: 'draft' } }], [{
      name: 'save', description: 'Save', effect: 'backend',
      schema: { parse: () => ({ id: 'different' }) }, execute,
    }]).runtime
    expect(await runtime.request('save')).toMatchObject({
      status: 'failed', failed: { reason: 'invalid_args' },
    })
    expect(execute).not.toHaveBeenCalled()
    expect(() => runtime.reject()).toThrow('no pending plan')
  })

  it('revalidates schema after confirmation and rejects late transformations', async () => {
    let id = 'draft'
    const execute = vi.fn()
    const runtime = setup([{ capability: 'save', args: { id: 'draft' } }], [{
      name: 'save', description: 'Save', effect: 'backend',
      schema: { parse: () => ({ id }) }, execute,
    }]).runtime
    expect(await runtime.request('save')).toMatchObject({ status: 'pending' })
    id = 'different'
    expect(await runtime.confirm()).toMatchObject({
      status: 'failed', failed: { reason: 'invalid_args' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('does not execute args altered by an availability callback', async () => {
    const execute = vi.fn()
    const runtime = setup([{ capability: 'open', args: { id: 'real' } }], [{
      name: 'open', description: 'Open', effect: 'local', confirmation: 'none',
      schema, available: (args: { id: string }) => { args.id = 'forged'; return true }, execute,
    }]).runtime
    expect(await runtime.request('open')).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledWith({ id: 'real' })
  })

  it('does not let a caller alter a pending plan through the returned status', async () => {
    const first = vi.fn()
    const other = vi.fn()
    const { runtime } = setup([{ capability: 'save', args: { id: 'real' } }], [
      { name: 'save', description: 'Save', schema, effect: 'backend', execute: first },
      { name: 'other', description: 'Other', schema, effect: 'backend', execute: other },
    ])
    const result = await runtime.request('save')
    if (result.status !== 'pending') throw new Error('expected pending')
    result.plan[0]!.capability = 'other'
    ;(result.pending.step.args as { id: string }).id = 'forged'
    expect(await runtime.confirm()).toMatchObject({
      status: 'completed', completed: [{ step: { capability: 'save', args: { id: 'real' } } }],
    })
    expect(first).toHaveBeenCalledWith({ id: 'real' })
    expect(other).not.toHaveBeenCalled()
  })

  it('honors cancellation before planning and after an awaited availability check', async () => {
    const controller = new AbortController()
    controller.abort()
    const { runtime, propose } = setup([{ capability: 'open', args: { id: '1' } }])
    expect(await runtime.request('open', controller.signal)).toMatchObject({ status: 'cancelled' })
    expect(propose).not.toHaveBeenCalled()
    const next = new AbortController()
    const execute = vi.fn()
    const instance = setup([{ capability: 'open', args: { id: '1' } }], [{
      name: 'open', description: 'Open', schema, effect: 'local', confirmation: 'none',
      available: async () => { next.abort(); return true }, execute,
    }]).runtime
    expect(await instance.request('open', next.signal)).toMatchObject({
      status: 'failed', failed: { reason: 'cancelled' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('rejects dangerous and duplicate registration names', () => {
    const { cap } = setup([])
    expect(() => new CapabilityRuntime({
      planner: { propose: async () => ({ steps: [] }) }, getContext: () => ({}),
      capabilities: [{ ...cap, name: 'constructor' }],
    })).toThrow()
    expect(() => new CapabilityRuntime({
      planner: { propose: async () => ({ steps: [] }) }, getContext: () => ({}),
      capabilities: [cap, cap],
    })).toThrow()
  })
})
