import { describe, expect, it, vi } from 'vitest'
import { CapabilityRuntime, type RuntimeEvent } from '../index.js'

describe('diagnostic events', () => {
  it('reports metadata only, without arguments or context', async () => {
    const events: RuntimeEvent[] = []
    const execute = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: {
        propose: async () => ({
          steps: [{ capability: 'save', args: { secret: 'private' } }],
          description: 'private explanation',
        }),
      },
      getContext: () => ({ token: 'private' }),
      capabilities: [
        {
          name: 'save',
          description: 'Save',
          effect: 'backend',
          schema: { parse: (input: unknown) => input },
          execute,
        },
      ],
      onEvent: (event) => events.push(event),
    })
    expect(await runtime.request('Save a private record')).toMatchObject({
      status: 'pending',
    })
    expect(execute).not.toHaveBeenCalled()
    expect(await runtime.confirm()).toMatchObject({ status: 'completed' })
    expect(events.map((event) => event.type)).toEqual([
      'planning_start',
      'planning_end',
      'step_check',
      'confirmation_required',
      'result',
      'step_check',
      'step_execute',
      'result',
    ])
    expect(JSON.stringify(events)).not.toContain('private')
  })

  it('ignores a broken listener instead of skipping checks or actions', async () => {
    const execute = vi.fn()
    const runtime = new CapabilityRuntime({
      planner: { propose: async () => ({ steps: [{ capability: 'open', args: {} }] }) },
      getContext: () => ({}),
      capabilities: [
        {
          name: 'open',
          description: 'Open',
          effect: 'local',
          confirmation: 'none',
          schema: { parse: (input: unknown) => input },
          execute,
        },
      ],
      onEvent: () => {
        throw new Error('listener failure')
      },
    })
    expect(await runtime.request('Open')).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledOnce()
  })
})
