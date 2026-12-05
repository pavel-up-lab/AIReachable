import { describe, expect, it, vi } from 'vitest'
import { createCapabilityBuilder, defineCapability, type Capability } from '../index.js'

describe('optional authoring helpers', () => {
  it('accepts inline argument fields with typed callbacks and generated guidance', async () => {
    let guidance: unknown
    const execute = vi.fn()
    const capability = defineCapability({
      name: 'counter.save',
      description: 'Persist a positive count',
      args: {
        amount: { type: 'integer', minimum: 1 },
        label: { type: 'string', minLength: 1 },
      },
      effect: 'backend',
      available: ({ amount, label }) => amount > 0 && label.length > 0,
      authorize: ({ amount }) => amount === 2,
      execute: ({ amount, label }) => execute(amount, label),
    })
    const sameContract: Capability<{ amount: number; label: string }> = capability
    const runtime = createCapabilityBuilder({
      propose: async ({ capabilities }) => {
        guidance = capabilities[0]?.parameters
        return {
          steps: [
            { capability: 'counter.save', args: { amount: 2, label: 'release' } },
          ],
        }
      },
    })
      .add(sameContract)
      .build(() => ({}))
    expect(await runtime.request('Save')).toMatchObject({
      status: 'pending',
      effect: 'backend',
    })
    expect(guidance).toMatchObject({
      additionalProperties: false,
      required: ['amount', 'label'],
      properties: { amount: { type: 'integer', minimum: 1 } },
    })
    expect(execute).not.toHaveBeenCalled()
    expect(await runtime.confirm()).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledWith(2, 'release')
  })

  it('rejects invalid inline shapes instead of accepting unchecked arguments', () => {
    expect(() =>
      defineCapability({
        name: 'invalid',
        description: 'Invalid shape',
        args: { amount: { type: 'integer', minimum: 2, maximum: 1 } },
        effect: 'local',
        execute: () => {},
      }),
    ).toThrow('args.amount.minimum: cannot exceed maximum')
  })

  it('keeps schema-inferred args and delegates runtime checks', async () => {
    let count = 0
    const execute = vi.fn(({ amount }: { amount: number }) => {
      count += amount
    })
    const add = defineCapability({
      name: 'counter.add',
      description: 'Add a positive integer',
      schema: {
        parse(input: unknown): { amount: number } {
          if (
            !input ||
            typeof input !== 'object' ||
            Array.isArray(input) ||
            Object.keys(input).length !== 1 ||
            !('amount' in input) ||
            typeof input.amount !== 'number' ||
            !Number.isSafeInteger(input.amount) ||
            input.amount < 1
          )
            throw new Error('Invalid amount')
          return { amount: input.amount }
        },
      },
      effect: 'local',
      confirmation: 'none',
      execute,
    })
    const runtime = createCapabilityBuilder({
      propose: async () => ({
        steps: [{ capability: 'counter.add', args: { amount: 2 } }],
      }),
    })
      .add(add)
      .build(() => ({ count }))
    expect(await runtime.request('Add two')).toMatchObject({ status: 'completed' })
    expect(count).toBe(2)
    expect(execute).toHaveBeenCalledWith({ amount: 2 })
  })

  it('keeps confirmation defaults even through helpers', async () => {
    const execute = vi.fn()
    const save = defineCapability({
      name: 'counter.save',
      description: 'Persist value',
      schema: { parse: (input: unknown) => input },
      effect: 'backend',
      execute,
    })
    const runtime = createCapabilityBuilder({
      propose: async () => ({ steps: [{ capability: 'counter.save', args: {} }] }),
    })
      .add(save)
      .build(() => ({}))
    expect(await runtime.request('Save')).toMatchObject({
      status: 'pending',
      effect: 'backend',
    })
    expect(execute).not.toHaveBeenCalled()
    expect(await runtime.confirm()).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledOnce()
  })

  it('uses the same validation for invalid registration', () => {
    const duplicate = defineCapability({
      name: 'same',
      description: 'Duplicate',
      schema: { parse: (input: unknown) => input },
      effect: 'local',
      execute: () => {},
    })
    expect(() =>
      createCapabilityBuilder({ propose: async () => ({ steps: [] }) })
        .add(duplicate)
        .add(duplicate)
        .build(() => ({})),
    ).toThrow('invalid capability declaration')
  })

  it('infers callback arguments in the short form and retains optional checks', async () => {
    let allowed = false
    const execute = vi.fn()
    const save = defineCapability(
      'counter.save',
      'Save the counter',
      {
        parse(input: unknown): { amount: number } {
          if (
            !input ||
            typeof input !== 'object' ||
            Array.isArray(input) ||
            Object.keys(input).length !== 1 ||
            !('amount' in input) ||
            typeof input.amount !== 'number'
          )
            throw new Error('Invalid amount')
          return { amount: input.amount }
        },
      },
      'backend',
      ({ amount }) => execute(amount),
      {
        authorize: ({ amount }) => allowed && amount === 2,
        parameters: { type: 'object' },
      },
    )
    const runtime = createCapabilityBuilder({
      propose: async () => ({
        steps: [{ capability: 'counter.save', args: { amount: 2 } }],
      }),
    })
      .add(save)
      .build(() => ({}))
    expect(await runtime.request('Save')).toMatchObject({
      status: 'failed',
      failed: { reason: 'denied' },
    })
    allowed = true
    expect(await runtime.request('Save')).toMatchObject({
      status: 'pending',
      effect: 'backend',
    })
    expect(execute).not.toHaveBeenCalled()
    expect(await runtime.confirm()).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledWith(2)
  })

  it('rejects missing required fields instead of creating an incomplete capability', () => {
    expect(() => (defineCapability as (...args: unknown[]) => unknown)('name')).toThrow(
      TypeError,
    )
  })
})
