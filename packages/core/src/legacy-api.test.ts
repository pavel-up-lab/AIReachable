import { describe, expect, it, vi } from 'vitest'
import { CapabilityRuntime, type Capability, type Planner } from './index.js'

// Keep this test on the original public API: no authoring helpers or generated args.
const parameters = {
  type: 'object',
  properties: { id: { type: 'string' } },
}
const schema = {
  parse(input: unknown): { id: string } {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).length !== 1 ||
      !Object.hasOwn(input, 'id') ||
      typeof (input as { id: unknown }).id !== 'string'
    ) {
      throw new Error('invalid id')
    }
    return { id: (input as { id: string }).id }
  },
}

describe('original public API compatibility', () => {
  it('uses the handwritten parser rather than treating parameters as validation', async () => {
    const execute = vi.fn()
    const propose = vi.fn(async (_request: unknown) => ({
      steps: [{ capability: 'note.open', args: { id: 12 } }],
    }))
    const capability: Capability<{ id: string }> = {
      name: 'note.open',
      description: 'Open a note',
      parameters,
      schema,
      effect: 'local',
      confirmation: 'none',
      execute,
    }
    const runtime = new CapabilityRuntime({
      planner: { propose },
      capabilities: [capability],
      getContext: () => ({ currentId: null }),
    })
    expect(await runtime.request('Open a note')).toMatchObject({
      status: 'failed',
      failed: { reason: 'invalid_args' },
    })
    expect(propose.mock.calls[0]?.[0]).toMatchObject({
      capabilities: [{ name: 'note.open', description: 'Open a note', parameters }],
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('retains backend confirmation and live authorization with a handwritten schema', async () => {
    let allowed = true
    let savedId: string | null = null
    const execute = vi.fn(({ id }: { id: string }) => {
      savedId = id
    })
    const planner: Planner = {
      propose: async () => ({
        steps: [{ capability: 'note.save', args: { id: 'n1' } }],
      }),
    }
    const capability: Capability<{ id: string }> = {
      name: 'note.save',
      description: 'Save a note',
      parameters,
      schema,
      effect: 'backend',
      authorize: () => allowed,
      execute,
    }
    const runtime = new CapabilityRuntime({
      planner,
      capabilities: [capability],
      getContext: () => ({ savedId }),
    })
    expect(await runtime.request('Save a note')).toMatchObject({
      status: 'pending',
      effect: 'backend',
    })
    expect(execute).not.toHaveBeenCalled()
    allowed = false
    expect(await runtime.confirm()).toMatchObject({
      status: 'failed',
      failed: { reason: 'denied' },
    })
    expect(execute).not.toHaveBeenCalled()
    allowed = true
    expect(await runtime.request('Save a note')).toMatchObject({ status: 'pending' })
    expect(await runtime.confirm()).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledExactlyOnceWith({ id: 'n1' })
    expect(savedId).toBe('n1')
  })
})
