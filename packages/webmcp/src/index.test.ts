import { describe, expect, it, vi } from 'vitest'
import type { RuntimeStatus } from '@aireachable/core'
import { CONTEXT_TOOL_NAME, registerPlanTools, SUBMIT_TOOL_NAME } from './index.js'
import type { ModelContext, PlanHost } from './index.js'

function setup() {
  const registered = new Map<string, Parameters<ModelContext['registerTool']>[0]>()
  const registrationSignals: AbortSignal[] = []
  const modelContext: ModelContext = {
    registerTool: vi.fn(async (tool, options) => {
      registered.set(tool.name, tool)
      registrationSignals.push(options.signal)
    }),
  }

  return {
    modelContext,
    registered,
    registrationSignals,
    invoke: (name: string, input: unknown, signal = new AbortController().signal) =>
      registered.get(name)!.execute(input, { signal }),
  }
}

function host(): PlanHost {
  return {
    describe: vi.fn(() => ({
      context: { projectId: 'p1' },
      capabilities: [{ name: 'project.edit', description: 'Edit project' }],
    })),
    submit: vi.fn(
      async () =>
        ({
          status: 'pending',
          completed: [],
          unattempted: [{ capability: 'private', args: { secret: 'token' } }],
          pending: {
            index: 0,
            step: { capability: 'private', args: { secret: 'token' } },
          },
          plan: [{ capability: 'private', args: { secret: 'token' } }],
          effect: 'backend',
          description: 'private explanation',
        }) as RuntimeStatus,
    ),
  }
}

describe('registerPlanTools', () => {
  it('does nothing without WebMCP', async () => {
    expect(await registerPlanTools(host(), undefined)).toBeNull()
  })

  it('offers context and accepts a plan without returning arguments or context', async () => {
    const { modelContext, registered, invoke, registrationSignals } = setup()
    const planHost = host()
    const registration = await registerPlanTools(planHost, modelContext)
    const submission = {
      context: { projectId: 'p1' },
      steps: [{ capability: 'project.edit', args: { secret: 'token' } }],
    }

    expect([...registered.keys()]).toEqual([CONTEXT_TOOL_NAME, SUBMIT_TOOL_NAME])
    expect(await invoke(CONTEXT_TOOL_NAME, {})).toEqual({
      context: { projectId: 'p1' },
      capabilities: [{ name: 'project.edit', description: 'Edit project' }],
    })
    expect(await invoke(SUBMIT_TOOL_NAME, submission)).toMatchObject({
      status: 'pending',
      completedCount: 0,
      unattemptedCount: 1,
      error: { code: 'INTERACTION_REQUIRED', outcome: 'not_started' },
    })
    expect(planHost.submit).toHaveBeenCalledWith(
      { steps: submission.steps },
      expect.any(AbortSignal),
      submission.context,
    )
    expect(registrationSignals).toHaveLength(2)
    expect(registrationSignals[0]).toBe(registrationSignals[1])

    registration?.abort()
    expect(registrationSignals[0]?.aborted).toBe(true)
    expect(await invoke(SUBMIT_TOOL_NAME, submission)).toEqual({
      status: 'unavailable',
      completedCount: 0,
      unattemptedCount: 0,
    })
    expect(planHost.submit).toHaveBeenCalledTimes(1)
  })

  it('returns a safe result on cancelled execution and host failure', async () => {
    const { modelContext, invoke } = setup()
    const planHost = host()
    await registerPlanTools(planHost, modelContext)
    const controller = new AbortController()
    controller.abort()

    expect(
      await invoke(
        SUBMIT_TOOL_NAME,
        { context: { projectId: 'p1' }, steps: [] },
        controller.signal,
      ),
    ).toEqual({
      status: 'unavailable',
      completedCount: 0,
      unattemptedCount: 0,
    })
    expect(planHost.submit).not.toHaveBeenCalled()

    vi.mocked(planHost.submit).mockRejectedValue(new Error('secret context'))
    expect(await invoke(SUBMIT_TOOL_NAME, { context: {}, steps: [] })).toEqual({
      status: 'unavailable',
      completedCount: 0,
      unattemptedCount: 0,
    })
  })

  it('refuses submission without a context snapshot', async () => {
    const { modelContext, invoke } = setup()
    const planHost = host()
    await registerPlanTools(planHost, modelContext)

    expect(await invoke(SUBMIT_TOOL_NAME, { steps: [] })).toEqual({
      status: 'invalid_plan',
      completedCount: 0,
      unattemptedCount: 0,
    })
    expect(planHost.submit).not.toHaveBeenCalled()
  })

  it('reports an unknown execution outcome without leaking the failed step', async () => {
    const { modelContext, invoke } = setup()
    const planHost = host()
    vi.mocked(planHost.submit).mockResolvedValue({
      status: 'failed',
      completed: [],
      unattempted: [],
      failed: {
        index: 0,
        step: { capability: 'secret', args: { key: 'secret' } },
        reason: 'execution_error',
        outcomeUnknown: true,
      },
    })
    await registerPlanTools(planHost, modelContext)

    expect(await invoke(SUBMIT_TOOL_NAME, { context: {}, steps: [] })).toMatchObject({
      status: 'failed',
      completedCount: 0,
      unattemptedCount: 0,
      outcomeUnknown: true,
      error: { code: 'OUTCOME_UNKNOWN', outcome: 'unknown' },
    })
  })

  it('rolls back both registrations if the second registration fails', async () => {
    const registrationSignals: AbortSignal[] = []
    const modelContext: ModelContext = {
      registerTool: vi.fn(async (_tool, options) => {
        registrationSignals.push(options.signal)
        if (registrationSignals.length === 2) throw new Error('registration failed')
      }),
    }

    expect(await registerPlanTools(host(), modelContext)).toBeNull()
    expect(registrationSignals[0]?.aborted).toBe(true)
  })
})
