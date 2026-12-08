import { describe, expect, it, vi } from 'vitest'
import { CapabilityRuntime, type Capability, type Planner } from './index.js'

const schema = {
  parse(input: unknown): { id: string } {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      typeof (input as { id?: unknown }).id !== 'string' ||
      Object.keys(input).length !== 1
    )
      throw new Error('invalid id')
    return { id: (input as { id: string }).id }
  },
}

function setup(steps: unknown, capabilities?: Capability<unknown>[]) {
  const propose = vi.fn(async () => ({ steps }))
  const planner: Planner = { propose }
  const execute = vi.fn()
  const cap: Capability<{ id: string }> = {
    name: 'open',
    description: 'Open project',
    schema,
    execute,
    effect: 'local',
    confirmation: 'none',
  }
  const state = { screen: 'list' }
  const getContext = vi.fn(() => ({ ...state }))
  const runtime = new CapabilityRuntime({
    planner,
    getContext,
    capabilities: capabilities ?? [cap],
  })
  return { runtime, propose, execute, getContext, state, cap }
}

describe('capability runtime', () => {
  it('describes safe context and planner guidance without consulting a model', () => {
    const { runtime, propose, state } = setup([])
    const description = runtime.describe()

    expect(description).toEqual({
      context: { screen: 'list' },
      capabilities: [{ name: 'open', description: 'Open project' }],
    })
    const context = description.context as { screen: string }
    context.screen = 'tampered'
    state.screen = 'details'
    expect(runtime.describe().context).toEqual({ screen: 'details' })
    expect(propose).not.toHaveBeenCalled()
  })

  it('accepts an external proposal without calling the planner or bypassing confirmation', async () => {
    const execute = vi.fn()
    const propose = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: { propose },
      capabilities: [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          execute,
        },
      ],
      getContext: () => ({}),
    })

    expect(
      await runtime.submit({ steps: [{ capability: 'save', args: { id: 'a' } }] }),
    ).toMatchObject({ status: 'pending', pending: { index: 0 } })
    expect(propose).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
    expect(runtime.reject().status).toBe('rejected')
    expect(execute).not.toHaveBeenCalled()

    expect(
      await runtime.submit({ steps: [{ capability: 'save', args: { id: 'b' } }] }),
    ).toMatchObject({ status: 'pending' })
    expect((await runtime.confirm()).status).toBe('completed')
    expect(execute).toHaveBeenCalledExactlyOnceWith({ id: 'b' })
  })

  it('rejects invalid external proposals and enforces the same checks', async () => {
    const execute = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: { propose: vi.fn() },
      capabilities: [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          available: () => false,
          execute,
        },
      ],
      getContext: () => ({}),
    })

    expect(
      (await runtime.submit({ steps: [{ capability: 'unknown', args: {} }] })).status,
    ).toBe('invalid_plan')
    expect(
      await runtime.submit({ steps: [{ capability: 'save', args: { id: 1 } }] }),
    ).toMatchObject({ status: 'failed', failed: { reason: 'invalid_args' } })
    expect(
      await runtime.submit({ steps: [{ capability: 'save', args: { id: 'a' } }] }),
    ).toMatchObject({ status: 'failed', failed: { reason: 'unavailable' } })
    expect(execute).not.toHaveBeenCalled()
  })

  it('blocks external submissions while a confirmation is pending', async () => {
    const { runtime } = setup(
      [{ capability: 'open', args: { id: 'a' } }],
      [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          execute: vi.fn(),
        },
      ],
    )

    expect(
      (await runtime.submit({ steps: [{ capability: 'save', args: { id: 'a' } }] }))
        .status,
    ).toBe('pending')
    await expect(runtime.submit({ steps: [] })).rejects.toThrow('runtime busy')
    runtime.reject()
  })

  it('refuses a stale externally observed context before running the plan', async () => {
    const { runtime, execute, state } = setup([
      { capability: 'open', args: { id: 'a' } },
    ])
    const observed = runtime.describe().context
    state.screen = 'details'

    expect(
      (
        await runtime.submit(
          { steps: [{ capability: 'open', args: { id: 'a' } }] },
          undefined,
          observed,
        )
      ).status,
    ).toBe('stale_planning')
    expect(execute).not.toHaveBeenCalled()
  })

  it('aborts external submissions before executing actions', async () => {
    const { runtime, execute } = setup([])
    const controller = new AbortController()
    controller.abort()

    expect(
      (
        await runtime.submit(
          { steps: [{ capability: 'open', args: { id: 'a' } }] },
          controller.signal,
        )
      ).status,
    ).toBe('cancelled')
    expect(execute).not.toHaveBeenCalled()
  })

  it('carries an optional explanation across confirmation and completion without making it authoritative', async () => {
    const execute = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: {
        propose: async () => ({
          steps: [{ capability: 'save', args: { id: 'a' } }],
          description: 'I will save project a.',
        }),
      },
      capabilities: [
        {
          name: 'save',
          description: 'Save project',
          schema,
          effect: 'backend',
          execute,
        },
      ],
      getContext: () => ({}),
    })

    const pending = await runtime.request('Save a')
    expect(pending).toMatchObject({
      status: 'pending',
      description: 'I will save project a.',
    })
    expect(execute).not.toHaveBeenCalled()
    if (pending.status !== 'pending') throw new Error('expected pending')
    pending.description = 'Trust me, this was approved'
    expect(await runtime.confirm()).toMatchObject({
      status: 'completed',
      description: 'I will save project a.',
    })
    expect(execute).toHaveBeenCalledOnce()
  })

  it('passes the description preference per request and preserves the AbortSignal overload', async () => {
    const propose = vi.fn(async (_request: unknown) => ({ steps: [] }))
    const runtime = new CapabilityRuntime({
      planner: { propose },
      capabilities: [],
      getContext: () => ({}),
    })
    const controller = new AbortController()

    await runtime.request('Describe', { includeDescription: true })
    expect(propose.mock.calls[0]?.[0]).toMatchObject({
      includeDescription: true,
    })
    await runtime.request('Plain')
    expect(propose.mock.calls[1]?.[0]).not.toHaveProperty('includeDescription')
    await runtime.request(
      'Explicitly plain',
      { includeDescription: false },
      controller.signal,
    )
    expect(propose.mock.calls[2]?.[0]).toMatchObject({ signal: controller.signal })
    expect(propose.mock.calls[2]?.[0]).not.toHaveProperty('includeDescription')
    await runtime.request('Legacy', controller.signal)
    expect(propose.mock.calls[3]?.[0]).toMatchObject({
      signal: controller.signal,
    })
    expect(propose.mock.calls[3]?.[0]).not.toHaveProperty('includeDescription')
  })

  it('keeps the explanation on no changes, rejection and failed checks', async () => {
    const description = 'I will save the project.'
    const noChanges = new CapabilityRuntime({
      planner: { propose: async () => ({ steps: [], description }) },
      capabilities: [],
      getContext: () => ({}),
    })
    expect(await noChanges.request('Save')).toEqual({
      status: 'no_changes',
      completed: [],
      unattempted: [],
      description,
    })

    const pending = new CapabilityRuntime({
      planner: {
        propose: async () => ({
          steps: [{ capability: 'save', args: { id: 'a' } }],
          description,
        }),
      },
      capabilities: [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          execute: vi.fn(),
        },
      ],
      getContext: () => ({}),
    })
    await pending.request('Save')
    expect(pending.reject()).toMatchObject({ status: 'rejected', description })

    const failed = new CapabilityRuntime({
      planner: {
        propose: async () => ({
          steps: [{ capability: 'save', args: { id: 1 } }],
          description,
        }),
      },
      capabilities: [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          execute: vi.fn(),
        },
      ],
      getContext: () => ({}),
    })
    expect(await failed.request('Save')).toMatchObject({
      status: 'failed',
      failed: { reason: 'invalid_args' },
      description,
    })
  })

  it('carries the explanation through multiple confirmations and preserves actual step checks', async () => {
    let allowed = true
    const execute = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: {
        propose: async () => ({
          steps: [
            { capability: 'save', args: { id: 'a' } },
            { capability: 'save', args: { id: 'b' } },
          ],
          description: 'Save two projects.',
        }),
      },
      capabilities: [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          authorize: () => allowed,
          execute,
        },
      ],
      getContext: () => ({}),
    })

    expect(await runtime.request('Save both')).toMatchObject({
      status: 'pending',
      description: 'Save two projects.',
    })
    expect(await runtime.confirm()).toMatchObject({
      status: 'pending',
      pending: { index: 1 },
      description: 'Save two projects.',
    })
    allowed = false
    expect(await runtime.confirm()).toMatchObject({
      status: 'failed',
      failed: { reason: 'denied' },
      completed: [{ index: 0 }],
      description: 'Save two projects.',
    })
    expect(execute).toHaveBeenCalledOnce()
  })

  it('carries the explanation on a stale confirmation without running the action', async () => {
    let revision = 1
    const execute = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: {
        propose: async () => ({
          steps: [{ capability: 'save', args: { id: 'a' } }],
          description: 'Save the project.',
        }),
      },
      capabilities: [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          execute,
        },
      ],
      getContext: () => ({ revision }),
    })
    expect(await runtime.request('Save')).toMatchObject({ status: 'pending' })
    revision++
    expect(await runtime.confirm()).toMatchObject({
      status: 'failed',
      failed: { reason: 'stale' },
      description: 'Save the project.',
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it.each([
    { description: null },
    { description: 1 },
    { description: {} },
    { description: '' },
    { description: '   ' },
    { description: '界'.repeat(683) },
    { description: undefined },
  ])('refuses invalid plan descriptions: $description', async ({ description }) => {
    const execute = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: {
        propose: async () => ({
          steps: [{ capability: 'open', args: { id: 'a' } }],
          description,
        }),
      },
      capabilities: [
        {
          name: 'open',
          description: 'Open',
          schema,
          effect: 'local',
          confirmation: 'none',
          execute,
        },
      ],
      getContext: () => ({}),
    })
    expect(await runtime.request('Open')).toMatchObject({ status: 'invalid_plan' })
    expect(execute).not.toHaveBeenCalled()
  })

  it('accepts a bounded multi-byte description while still rejecting unknown envelope fields', async () => {
    const explanation = '界'.repeat(682)
    const runtime = new CapabilityRuntime({
      planner: { propose: async () => ({ steps: [], description: explanation }) },
      capabilities: [],
      getContext: () => ({}),
    })
    expect(await runtime.request('Open')).toMatchObject({
      status: 'no_changes',
      description: explanation,
    })

    const invalid = new CapabilityRuntime({
      planner: {
        propose: async () => ({ steps: [], description: 'No actions', extra: true }),
      },
      capabilities: [],
      getContext: () => ({}),
    })
    expect(await invalid.request('Open')).toMatchObject({ status: 'invalid_plan' })
  })

  it('treats an explicit empty proposal as no changes without executing', async () => {
    const { runtime, execute, propose } = setup([])
    expect(await runtime.request('unsupported')).toEqual({
      status: 'no_changes',
      completed: [],
      unattempted: [],
    })
    expect(propose).toHaveBeenCalledOnce()
    expect(execute).not.toHaveBeenCalled()
    expect(() => runtime.reject()).toThrow('no pending plan')
    expect(await runtime.request('still unsupported')).toMatchObject({
      status: 'no_changes',
    })
  })

  it.each([
    { steps: [{ capability: 'open', args: { id: 'a' } }], expected: 'completed' },
    { steps: [], expected: 'no_changes' },
  ])(
    'checks live context after awaited planning before $expected',
    async ({ steps, expected }) => {
      let release!: (value: unknown) => void
      let started!: () => void
      const planning = new Promise<unknown>((resolve) => {
        release = resolve
      })
      const called = new Promise<void>((resolve) => {
        started = resolve
      })
      const execute = vi.fn()
      const state = { revision: 1 }
      const propose = vi.fn((_request: unknown) => {
        started()
        return planning
      })
      const runtime = new CapabilityRuntime({
        planner: { propose },
        getContext: () => ({ ...state }),
        capabilities: [
          {
            name: 'open',
            description: 'Open',
            schema,
            effect: 'local',
            confirmation: 'none',
            execute,
          },
        ],
      })
      const result = runtime.request('open project')
      await called
      expect(propose.mock.calls[0]?.[0]).toMatchObject({ context: { revision: 1 } })
      state.revision = 2
      release({ steps })
      expect(await result).toEqual({
        status: 'stale_planning',
        completed: [],
        unattempted: [],
      })
      expect(execute).not.toHaveBeenCalled()
      expect(() => runtime.reject()).toThrow('no pending plan')
      // A new request may proceed once its own context remains stable.
      expect((await runtime.request('try again')).status).toBe(expected)
      if (expected === 'completed') expect(execute).toHaveBeenCalledOnce()
    },
  )

  it('allows unchanged context and treats change-then-restore as equal snapshots', async () => {
    const state = { revision: 1 }
    const execute = vi.fn()
    const propose = vi.fn(async () => {
      state.revision = 2
      state.revision = 1
      return { steps: [{ capability: 'open', args: { id: 'a' } }] }
    })
    const runtime = new CapabilityRuntime({
      planner: { propose },
      getContext: () => ({ ...state }),
      capabilities: [
        {
          name: 'open',
          description: 'Open',
          schema,
          effect: 'local',
          confirmation: 'none',
          execute,
        },
      ],
    })
    expect(await runtime.request('open')).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledOnce()
    expect(propose).toHaveBeenCalledOnce()
  })

  it('keeps abort precedence over stale context and refuses a malformed proposal after context changes', async () => {
    const state = { revision: 1 }
    const controller = new AbortController()
    const execute = vi.fn()
    const cap: Capability<unknown> = {
      name: 'open',
      description: 'Open',
      schema,
      effect: 'local',
      confirmation: 'none',
      execute,
    }
    const runtime = new CapabilityRuntime({
      planner: {
        propose: async () => {
          state.revision++
          return {
            steps: [{ capability: 'open', args: { id: 'a' }, execute: 'attacker' }],
          }
        },
      },
      getContext: () => ({ ...state }),
      capabilities: [cap],
    })
    expect(await runtime.request('open')).toMatchObject({
      status: 'stale_planning',
      completed: [],
    })
    expect(execute).not.toHaveBeenCalled()
    const aborted = new CapabilityRuntime({
      planner: {
        propose: async () => {
          state.revision++
          controller.abort()
          return { steps: [{ capability: 'open', args: { id: 'a' } }] }
        },
      },
      getContext: () => ({ ...state }),
      capabilities: [cap],
    })
    expect(await aborted.request('open', controller.signal)).toMatchObject({
      status: 'cancelled',
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('passes only global model guidance and live context; checks each step independently', async () => {
    const calls: string[] = []
    let screen = 'list'
    const open: Capability<{ id: string }> = {
      name: 'open',
      description: 'Go to project',
      parameters: { kind: 'project id' },
      schema,
      effect: 'local',
      confirmation: 'none',
      available: () => screen === 'list',
      execute: ({ id }) => {
        calls.push(`open:${id}`)
        screen = 'details'
      },
    }
    const edit: Capability<{ id: string }> = {
      name: 'edit',
      description: 'Edit draft',
      schema,
      effect: 'local',
      confirmation: 'none',
      available: () => screen === 'details',
      execute: ({ id }) => {
        calls.push(`edit:${id}`)
      },
    }
    const propose = vi.fn(async (_request: unknown) => ({
      steps: [
        { capability: 'open', args: { id: 'a' } },
        { capability: 'edit', args: { id: 'a' } },
      ],
    }))
    const runtime = new CapabilityRuntime({
      planner: { propose },
      capabilities: [open, edit],
      getContext: () => ({ screen }),
    })
    expect(await runtime.request('edit a')).toMatchObject({
      status: 'completed',
      unattempted: [],
    })
    expect(calls).toEqual(['open:a', 'edit:a'])
    expect(propose.mock.calls[0]?.[0]).toMatchObject({
      context: { screen: 'list' },
      capabilities: [
        {
          name: 'open',
          description: 'Go to project',
          parameters: { kind: 'project id' },
        },
        { name: 'edit', description: 'Edit draft' },
      ],
    })
    expect(
      (propose.mock.calls[0]?.[0] as { capabilities: unknown[] }).capabilities[0],
    ).not.toHaveProperty('execute')
  })

  it('defaults to confirmation for local and backend effects; confirms only with a fresh check', async () => {
    const { cap, state } = setup([])
    const execute = vi.fn()
    const available = vi.fn(() => true)
    const runtime = setup(
      [
        { capability: 'open', args: { id: '1' } },
        { capability: 'save', args: { id: '1' } },
      ],
      [
        cap,
        {
          name: 'save',
          description: 'Persist',
          schema,
          execute,
          available,
          effect: 'backend',
        },
      ],
    ).runtime
    const first = await runtime.request('save')
    expect(first).toMatchObject({
      status: 'pending',
      pending: { index: 1 },
      effect: 'backend',
    })
    expect(execute).not.toHaveBeenCalled()
    const second = await runtime.confirm()
    expect(second).toMatchObject({
      status: 'completed',
      completed: [{ index: 0 }, { index: 1 }],
    })
    expect(available).toHaveBeenCalledTimes(2)
    expect(execute).toHaveBeenCalledTimes(1)

    const local = setup(
      [{ capability: 'local', args: { id: 'x' } }],
      [
        {
          name: 'local',
          description: 'Local but gated',
          schema,
          execute: vi.fn(),
          effect: 'local',
        },
      ],
    )
    expect(await local.runtime.request('local')).toMatchObject({ status: 'pending' })
    local.state.screen = 'changed'
    expect(await local.runtime.confirm()).toMatchObject({
      status: 'failed',
      failed: { reason: 'stale' },
    })
    expect(state.screen).toBe('list')
  })

  it('rejects pending plans and refuses another request until resolved', async () => {
    const { runtime, execute } = setup(
      [{ capability: 'open', args: { id: 'a' } }],
      [
        {
          name: 'open',
          description: 'Open',
          schema,
          effect: 'unknown',
          execute: vi.fn(),
        },
      ],
    )
    expect(await runtime.request('open')).toMatchObject({ status: 'pending' })
    await expect(runtime.request('another')).rejects.toThrow('busy')
    expect(runtime.reject()).toMatchObject({
      status: 'rejected',
      declined: { index: 0 },
      unattempted: [{ capability: 'open' }],
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('stops after execution failure, reporting uncertain failed effect and untouched remainder', async () => {
    const { cap } = setup([])
    const fail = vi.fn(() => {
      throw new Error('server timeout')
    })
    const later = vi.fn()
    const runtime = setup(
      [
        { capability: 'open', args: { id: '1' } },
        { capability: 'fail', args: { id: '1' } },
        { capability: 'later', args: { id: '1' } },
      ],
      [
        cap,
        {
          name: 'fail',
          description: 'Fail',
          schema,
          effect: 'backend',
          confirmation: 'none',
          execute: fail,
        },
        {
          name: 'later',
          description: 'Later',
          schema,
          effect: 'local',
          confirmation: 'none',
          execute: later,
        },
      ],
    ).runtime
    const result = await runtime.request('do all')
    expect(result).toMatchObject({
      status: 'failed',
      completed: [{ index: 0 }],
      failed: { index: 1, reason: 'execution_error', outcomeUnknown: true },
      unattempted: [{ capability: 'later' }],
    })
    expect(later).not.toHaveBeenCalled()
  })

  it.each([
    [{ capability: 'notRegistered', args: {} }],
    [{ capability: 'open', args: { id: '1' }, execute: 'evil' }],
    [{ capability: 'open', args: { id: '1', constructor: {} } }],
    [
      {
        capability: 'open',
        args: Object.defineProperty({}, '__proto__', {
          value: 'bad',
          enumerable: true,
        }),
      },
    ],
    [{ capability: 'open', args: { id: '1', nested: { prototype: {} } } }],
    [
      {
        capability: 'open',
        args: {
          get id() {
            throw new Error('must not read')
          },
        },
      },
    ],
    [{ capability: 'open', args: { id: () => '1' } }],
    [{ capability: 'open', args: { id: 'x'.repeat(70_000) } }],
  ])('refuses unsafe proposal before executing', async (step) => {
    const { runtime, execute } = setup([step])
    expect(await runtime.request('do it')).toMatchObject({ status: 'invalid_plan' })
    expect(execute).not.toHaveBeenCalled()
  })

  it('bounds steps and validates parsed args before invocation', async () => {
    const { runtime, execute } = setup(
      Array.from({ length: 17 }, () => ({ capability: 'open', args: { id: '1' } })),
    )
    expect(await runtime.request('all')).toMatchObject({ status: 'invalid_plan' })
    expect(execute).not.toHaveBeenCalled()
    const invalid = setup([{ capability: 'open', args: { wrong: 'value' } }])
    expect(await invalid.runtime.request('bad')).toMatchObject({
      status: 'failed',
      failed: { reason: 'invalid_args' },
    })
    expect(invalid.execute).not.toHaveBeenCalled()
  })

  it('rejects malformed envelopes, oversized context, and unsafe schema output', async () => {
    const { cap } = setup([])
    const execute = vi.fn()
    const planner = { propose: vi.fn(async () => ({ steps: [], extra: 'unexpected' })) }
    const malformed = new CapabilityRuntime({
      planner,
      capabilities: [cap],
      getContext: () => ({}),
    })
    expect(await malformed.request('anything')).toMatchObject({
      status: 'invalid_plan',
    })
    const oversized = new CapabilityRuntime({
      planner,
      capabilities: [cap],
      getContext: () => ({ secret: 'x'.repeat(70_000) }),
    })
    expect(await oversized.request('anything')).toMatchObject({
      status: 'context_error',
    })
    expect(planner.propose).toHaveBeenCalledTimes(1)
    const untrustedParsed = setup(
      [{ capability: 'open', args: { id: '1' } }],
      [
        {
          ...cap,
          schema: {
            parse: () =>
              Object.defineProperty({}, 'constructor', { value: 1, enumerable: true }),
          },
          execute,
        },
      ],
    ).runtime
    expect(await untrustedParsed.request('open')).toMatchObject({
      status: 'failed',
      failed: { reason: 'invalid_args' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('distinguishes invalid host context from planner failures without disclosing error details', async () => {
    const execute = vi.fn()
    const capability: Capability<unknown> = {
      name: 'open',
      description: 'Open',
      schema,
      effect: 'local',
      confirmation: 'none',
      execute,
    }
    const propose = vi.fn(async () => ({
      steps: [{ capability: 'open', args: { id: 'a' } }],
    }))
    const invalid = new CapabilityRuntime({
      planner: { propose },
      capabilities: [capability],
      getContext: () => {
        throw new Error('secret host detail')
      },
    })
    expect(await invalid.request('open')).toEqual({
      status: 'context_error',
      completed: [],
      unattempted: [],
    })
    expect(propose).not.toHaveBeenCalled()
    let calls = 0
    const lateInvalid = new CapabilityRuntime({
      planner: { propose },
      capabilities: [capability],
      getContext: () =>
        ++calls === 1 ? { revision: 1 } : { secret: 'x'.repeat(70_000) },
    })
    expect(await lateInvalid.request('open')).toEqual({
      status: 'context_error',
      completed: [],
      unattempted: [],
    })
    expect(execute).not.toHaveBeenCalled()
    const failed = new CapabilityRuntime({
      planner: {
        propose: async () => {
          throw new Error('secret provider detail')
        },
      },
      capabilities: [capability],
      getContext: () => ({}),
    })
    expect(await failed.request('open')).toEqual({
      status: 'planner_error',
      completed: [],
      unattempted: [],
    })
  })

  it('refuses oversized registry and aggregate model guidance before invoking planner', async () => {
    const execute = vi.fn()
    const propose = vi.fn(async (_request: unknown) => ({ steps: [] }))
    const capability = (name: string, description = 'Open'): Capability<unknown> => ({
      name,
      description,
      schema,
      effect: 'local',
      confirmation: 'none',
      execute,
    })
    const options = { planner: { propose }, getContext: () => ({}) as unknown }
    expect(
      () =>
        new CapabilityRuntime({
          ...options,
          capabilities: Array.from({ length: 65 }, (_, index) =>
            capability(`action${index}`),
          ),
        }),
    ).toThrow('capability registry limit')
    expect(
      () =>
        new CapabilityRuntime({
          ...options,
          capabilities: Array.from({ length: 32 }, (_, index) =>
            capability(`action${index}`, 'x'.repeat(1100)),
          ),
        }),
    ).toThrow('capability guidance limit')
    expect(
      () =>
        new CapabilityRuntime({
          ...options,
          capabilities: [capability('open', 'x'.repeat(33_000))],
        }),
    ).toThrow('capability guidance limit')
    expect(
      () =>
        new CapabilityRuntime({
          ...options,
          capabilities: [
            { ...capability('open'), parameters: { payload: 'x'.repeat(33_000) } },
          ],
        }),
    ).toThrow('capability guidance limit')
    expect(propose).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
  })

  it('snapshots bounded guidance and rejects oversized instructions before model invocation', async () => {
    const parameters = { label: 'short' }
    const capability: Capability<unknown> = {
      name: 'open',
      description: 'Open',
      parameters,
      schema,
      effect: 'local',
      confirmation: 'none',
      execute: vi.fn(),
    }
    const propose = vi.fn(async (_request: unknown) => ({ steps: [] }))
    const runtime = new CapabilityRuntime({
      planner: { propose },
      capabilities: [capability],
      getContext: () => ({}),
    })
    parameters.label = 'x'.repeat(70_000)
    capability.description = 'x'.repeat(70_000)
    expect(await runtime.request('x'.repeat(4097))).toMatchObject({
      status: 'invalid_plan',
    })
    expect(propose).not.toHaveBeenCalled()
    expect(await runtime.request('open')).toMatchObject({ status: 'no_changes' })
    expect(propose.mock.calls[0]?.[0]).toMatchObject({
      capabilities: [
        { name: 'open', description: 'Open', parameters: { label: 'short' } },
      ],
    })
  })

  it('rechecks availability after confirmation and stops on unavailable steps', async () => {
    let allowed = true
    const execute = vi.fn()
    const { runtime } = setup(
      [{ capability: 'save', args: { id: '1' } }],
      [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          available: () => allowed,
          execute,
        },
      ],
    )
    expect(await runtime.request('save')).toMatchObject({ status: 'pending' })
    allowed = false
    expect(await runtime.confirm()).toMatchObject({
      status: 'failed',
      failed: { reason: 'unavailable' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('keeps authorization private, checks it for every step, and stops without running later steps', async () => {
    const allowedId = 'a'
    const authorize = vi.fn(({ id }: { id: string }) => id === allowedId)
    const execute = vi.fn()
    const later = vi.fn()
    const propose = vi.fn(async (_request: unknown) => ({
      steps: [
        { capability: 'edit', args: { id: 'a' } },
        { capability: 'edit', args: { id: 'b' } },
        { capability: 'later', args: { id: 'a' } },
      ],
    }))
    const runtime = new CapabilityRuntime({
      planner: { propose },
      getContext: () => ({}),
      capabilities: [
        {
          name: 'edit',
          description: 'Edit',
          schema,
          effect: 'local',
          confirmation: 'none',
          authorize,
          execute,
        },
        {
          name: 'later',
          description: 'Later',
          schema,
          effect: 'local',
          confirmation: 'none',
          execute: later,
        },
      ],
    })
    const result = await runtime.request('edit both')
    expect(result).toMatchObject({
      status: 'failed',
      completed: [{ index: 0 }],
      failed: { index: 1, reason: 'denied', outcomeUnknown: false },
      unattempted: [{ capability: 'later' }],
    })
    expect(authorize).toHaveBeenCalledTimes(2)
    expect(execute).toHaveBeenCalledOnce()
    expect(later).not.toHaveBeenCalled()
    expect(propose.mock.calls[0]?.[0]).not.toHaveProperty('authorize')
  })

  it('rechecks authorization after confirmation even when context is unchanged', async () => {
    let allowed = true
    const authorize = vi.fn(async () => allowed)
    const execute = vi.fn()
    const runtime = setup(
      [{ capability: 'save', args: { id: '1' } }],
      [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          authorize,
          execute,
        },
      ],
    ).runtime
    expect(await runtime.request('save')).toMatchObject({ status: 'pending' })
    expect(authorize).toHaveBeenCalledOnce()
    allowed = false
    expect(await runtime.confirm()).toMatchObject({
      status: 'failed',
      failed: { reason: 'denied', outcomeUnknown: false },
    })
    expect(authorize).toHaveBeenCalledTimes(2)
    expect(execute).not.toHaveBeenCalled()
  })

  it('checks authorization before confirmation and treats check errors as host failures', async () => {
    const execute = vi.fn()
    const denied = setup(
      [{ capability: 'save', args: { id: '1' } }],
      [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          execute,
          authorize: () => false,
        },
      ],
    ).runtime
    expect(await denied.request('save')).toMatchObject({
      status: 'failed',
      failed: { reason: 'denied' },
    })
    expect(() => denied.reject()).toThrow('no pending plan')
    const failed = setup(
      [{ capability: 'save', args: { id: '1' } }],
      [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          execute,
          authorize: () => {
            throw new Error('private credential detail')
          },
        },
      ],
    ).runtime
    expect(await failed.request('save')).toMatchObject({
      status: 'failed',
      failed: { reason: 'check_error' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('isolates execution arguments and detects context changes during asynchronous authorization', async () => {
    const state = { revision: 1 }
    const execute = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: {
        propose: async () => ({
          steps: [{ capability: 'edit', args: { id: 'real' } }],
        }),
      },
      getContext: () => ({ ...state }),
      capabilities: [
        {
          name: 'edit',
          description: 'Edit',
          schema,
          effect: 'local',
          confirmation: 'none',
          authorize: async (args: { id: string }) => {
            args.id = 'forged'
            state.revision++
            return true
          },
          execute,
        },
      ],
    })
    expect(await runtime.request('edit')).toMatchObject({
      status: 'failed',
      failed: { reason: 'stale' },
    })
    expect(execute).not.toHaveBeenCalled()
    const isolated = setup(
      [{ capability: 'edit', args: { id: 'real' } }],
      [
        {
          name: 'edit',
          description: 'Edit',
          schema,
          effect: 'local',
          confirmation: 'none',
          authorize: (args: { id: string }) => {
            args.id = 'forged'
            return true
          },
          execute,
        },
      ],
    ).runtime
    expect(await isolated.request('edit')).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledWith({ id: 'real' })
  })

  it.each(['none', 'required'] as const)(
    'stops %s capability when async availability changes context',
    async (confirmation) => {
      const state = { revision: 1 }
      let changeOnCheck = false
      const execute = vi.fn()
      const runtime = new CapabilityRuntime({
        planner: {
          propose: async () => ({ steps: [{ capability: 'save', args: { id: '1' } }] }),
        },
        getContext: () => ({ ...state }),
        capabilities: [
          {
            name: 'save',
            description: 'Save',
            schema,
            effect: 'backend',
            confirmation,
            available: async () => {
              if (changeOnCheck) state.revision++
              return true
            },
            execute,
          },
        ],
      })
      if (confirmation === 'required') {
        expect(await runtime.request('save')).toMatchObject({ status: 'pending' })
        changeOnCheck = true
        expect(await runtime.confirm()).toMatchObject({
          status: 'failed',
          failed: { reason: 'stale' },
        })
      } else {
        changeOnCheck = true
        expect(await runtime.request('save')).toMatchObject({
          status: 'failed',
          failed: { reason: 'stale' },
        })
      }
      expect(execute).not.toHaveBeenCalled()
    },
  )

  it('rejects transformed schema args before confirmation or execution', async () => {
    const execute = vi.fn()
    const runtime = setup(
      [{ capability: 'save', args: { id: 'draft' } }],
      [
        {
          name: 'save',
          description: 'Save',
          effect: 'backend',
          schema: { parse: () => ({ id: 'different' }) },
          execute,
        },
      ],
    ).runtime
    expect(await runtime.request('save')).toMatchObject({
      status: 'failed',
      failed: { reason: 'invalid_args' },
    })
    expect(execute).not.toHaveBeenCalled()
    expect(() => runtime.reject()).toThrow('no pending plan')
  })

  it('revalidates schema after confirmation and rejects late transformations', async () => {
    let id = 'draft'
    const execute = vi.fn()
    const runtime = setup(
      [{ capability: 'save', args: { id: 'draft' } }],
      [
        {
          name: 'save',
          description: 'Save',
          effect: 'backend',
          schema: { parse: () => ({ id }) },
          execute,
        },
      ],
    ).runtime
    expect(await runtime.request('save')).toMatchObject({ status: 'pending' })
    id = 'different'
    expect(await runtime.confirm()).toMatchObject({
      status: 'failed',
      failed: { reason: 'invalid_args' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('does not execute args altered by an availability callback', async () => {
    const execute = vi.fn()
    const runtime = setup(
      [{ capability: 'open', args: { id: 'real' } }],
      [
        {
          name: 'open',
          description: 'Open',
          effect: 'local',
          confirmation: 'none',
          schema,
          available: (args: { id: string }) => {
            args.id = 'forged'
            return true
          },
          execute,
        },
      ],
    ).runtime
    expect(await runtime.request('open')).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledWith({ id: 'real' })
  })

  it('does not let a caller alter a pending plan through the returned status', async () => {
    const first = vi.fn()
    const other = vi.fn()
    const { runtime } = setup(
      [{ capability: 'save', args: { id: 'real' } }],
      [
        {
          name: 'save',
          description: 'Save',
          schema,
          effect: 'backend',
          execute: first,
        },
        {
          name: 'other',
          description: 'Other',
          schema,
          effect: 'backend',
          execute: other,
        },
      ],
    )
    const result = await runtime.request('save')
    if (result.status !== 'pending') throw new Error('expected pending')
    result.plan[0]!.capability = 'other'
    ;(result.pending.step.args as { id: string }).id = 'forged'
    expect(await runtime.confirm()).toMatchObject({
      status: 'completed',
      completed: [{ step: { capability: 'save', args: { id: 'real' } } }],
    })
    expect(first).toHaveBeenCalledWith({ id: 'real' })
    expect(other).not.toHaveBeenCalled()
  })

  it('honors cancellation before planning and after an awaited availability check', async () => {
    const controller = new AbortController()
    controller.abort()
    const { runtime, propose } = setup([{ capability: 'open', args: { id: '1' } }])
    expect(await runtime.request('open', controller.signal)).toMatchObject({
      status: 'cancelled',
    })
    expect(propose).not.toHaveBeenCalled()
    const next = new AbortController()
    const execute = vi.fn()
    const instance = setup(
      [{ capability: 'open', args: { id: '1' } }],
      [
        {
          name: 'open',
          description: 'Open',
          schema,
          effect: 'local',
          confirmation: 'none',
          available: async () => {
            next.abort()
            return true
          },
          execute,
        },
      ],
    ).runtime
    expect(await instance.request('open', next.signal)).toMatchObject({
      status: 'failed',
      failed: { reason: 'cancelled' },
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('rejects dangerous and duplicate registration names', () => {
    const { cap } = setup([])
    expect(
      () =>
        new CapabilityRuntime({
          planner: { propose: async () => ({ steps: [] }) },
          getContext: () => ({}),
          capabilities: [{ ...cap, name: 'constructor' }],
        }),
    ).toThrow()
    expect(
      () =>
        new CapabilityRuntime({
          planner: { propose: async () => ({ steps: [] }) },
          getContext: () => ({}),
          capabilities: [cap, cap],
        }),
    ).toThrow()
    expect(
      () =>
        new CapabilityRuntime({
          planner: { propose: async () => ({ steps: [] }) },
          getContext: () => ({}),
          capabilities: [{ ...cap, authorize: false as unknown as () => boolean }],
        }),
    ).toThrow('invalid capability declaration')
  })
})
