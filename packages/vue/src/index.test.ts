import { describe, expect, it, vi } from 'vitest'
import { effectScope, reactive, watchEffect } from 'vue'
import type { Capability, Planner, RuntimeOptions } from '@aireachable/core'
import { CapabilityRuntimeUsageError, useCapabilityRuntime } from './index.js'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function setup(
  planner: Planner,
  execute: Capability['execute'] = vi.fn(),
  getContext = () => ({ id: 'a' }),
): RuntimeOptions {
  const capability: Capability = {
    name: 'items.select',
    description: 'Select item',
    schema: { parse: (value: unknown) => value },
    effect: 'local',
    confirmation: 'required',
    execute,
  }
  return { planner, capabilities: [capability], getContext }
}

const plan = { steps: [{ capability: 'items.select', args: { id: 'b' } }] }

describe('useCapabilityRuntime', () => {
  it('submits external plans without calling the planner and preserves UI approval', async () => {
    const propose = vi.fn()
    const execute = vi.fn()
    const scope = effectScope()
    const runtime = scope.run(() => useCapabilityRuntime(setup({ propose }, execute)))!

    expect(runtime.describe()).toMatchObject({
      context: { id: 'a' },
      capabilities: [{ name: 'items.select' }],
    })
    expect((await runtime.submit(plan)).status).toBe('pending')
    expect(runtime.pending.value?.pending.step.capability).toBe('items.select')
    expect(propose).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
    await expect(runtime.submit(plan)).rejects.toBeInstanceOf(
      CapabilityRuntimeUsageError,
    )
    expect(runtime.reject().status).toBe('rejected')
    expect(execute).not.toHaveBeenCalled()
    scope.stop()
  })

  it('passes an optional description preference to the planner', async () => {
    const propose = vi.fn(async (_request: unknown) => ({ steps: [] }))
    const scope = effectScope()
    const runtime = scope.run(() => useCapabilityRuntime(setup({ propose })))!

    expect(
      await runtime.request('explain', { includeDescription: true }),
    ).toMatchObject({
      status: 'no_changes',
    })
    expect(propose.mock.calls[0]?.[0]).toMatchObject({
      includeDescription: true,
      signal: expect.any(AbortSignal),
    })
    await runtime.request('plain')
    expect(propose.mock.calls[1]?.[0]).not.toHaveProperty('includeDescription')
    scope.stop()
  })

  it('keeps pending confirmation and rejection isolated between instances', async () => {
    const execute = vi.fn()
    const scope = effectScope()
    const [first, second] = scope.run(() => {
      const options = setup({ propose: async () => plan }, execute)
      return [useCapabilityRuntime(options), useCapabilityRuntime(options)] as const
    })!
    const observed: string[] = []
    scope.run(() =>
      watchEffect(
        () => {
          observed.push(first.status.value?.status ?? 'empty')
        },
        { flush: 'sync' },
      ),
    )

    expect((await first.request('select')).status).toBe('pending')
    expect(first.status.value?.status).toBe('pending')
    expect(first.pending.value?.pending.step.capability).toBe('items.select')
    expect(second.status.value).toBeNull()
    expect(second.pending.value).toBeNull()
    expect((await second.request('select')).status).toBe('pending')
    expect(first.reject().status).toBe('rejected')
    expect(first.pending.value).toBeNull()
    expect((await second.confirm()).status).toBe('completed')
    expect(second.pending.value).toBeNull()
    expect(execute).toHaveBeenCalledTimes(1)
    expect(observed).toEqual(['empty', 'pending', 'rejected'])
    scope.stop()
  })

  it('uses host reactive values from fresh plain context and detects stale confirmation', async () => {
    const host = reactive({ id: 'a' })
    const propose = vi.fn(async ({ context }: { context: unknown }) => {
      expect(context).toEqual({ id: host.id })
      return plan
    })
    const execute = vi.fn()
    const scope = effectScope()
    const runtime = scope.run(() =>
      useCapabilityRuntime(setup({ propose }, execute, () => ({ id: host.id }))),
    )!
    expect((await runtime.request('first')).status).toBe('pending')
    host.id = 'b'
    const result = await runtime.confirm()
    expect(result).toMatchObject({ status: 'failed', failed: { reason: 'stale' } })
    expect(execute).not.toHaveBeenCalled()
    expect((await runtime.request('second')).status).toBe('pending')
    expect(propose).toHaveBeenCalledTimes(2)
    scope.stop()
  })

  it('preserves no_changes and failed outcomes rather than throwing them as errors', async () => {
    const scope = effectScope()
    const empty = scope.run(() =>
      useCapabilityRuntime(setup({ propose: async () => ({ steps: [] }) })),
    )!
    expect((await empty.request('nothing')).status).toBe('no_changes')
    expect(empty.error.value).toBeNull()
    const failed = scope.run(() =>
      useCapabilityRuntime(
        setup({ propose: async () => plan }, async () => {
          throw new Error('execution failed')
        }),
      ),
    )!
    expect((await failed.request('run')).status).toBe('pending')
    expect(await failed.confirm()).toMatchObject({
      status: 'failed',
      failed: { reason: 'execution_error', outcomeUnknown: true },
    })
    expect(failed.error.value).toBeNull()
    scope.stop()
  })

  it('aborts in-flight planning on cancel and suppresses late updates after disposal', async () => {
    const waiting = deferred<unknown>()
    const signals: AbortSignal[] = []
    const planner: Planner = {
      propose: ({ signal }) => {
        signals.push(signal!)
        return waiting.promise
      },
    }
    const scope = effectScope()
    const runtime = scope.run(() => useCapabilityRuntime(setup(planner)))!
    const action = runtime.request('wait')
    expect(runtime.busy.value).toBe(true)
    runtime.cancel()
    expect(signals[0]?.aborted).toBe(true)
    waiting.resolve(plan)
    expect((await action).status).toBe('cancelled')
    expect(runtime.status.value?.status).toBe('cancelled')
    expect(runtime.busy.value).toBe(false)

    const late = deferred<unknown>()
    const otherScope = effectScope()
    const other = otherScope.run(() =>
      useCapabilityRuntime(
        setup({
          propose: ({ signal }) => {
            signals.push(signal!)
            return late.promise
          },
        }),
      ),
    )!
    const inFlight = other.request('wait')
    otherScope.stop()
    expect(signals[1]?.aborted).toBe(true)
    late.resolve(plan)
    expect((await inFlight).status).toBe('cancelled')
    expect(other.status.value).toBeNull()
    expect(other.error.value).toBeNull()
    expect(other.busy.value).toBe(false)
    await expect(other.request('again')).rejects.toBeInstanceOf(
      CapabilityRuntimeUsageError,
    )
    scope.stop()
  })

  it('blocks concurrent requests and repeated confirmations without losing the first result', async () => {
    const waiting = deferred<unknown>()
    const scope = effectScope()
    const runtime = scope.run(() =>
      useCapabilityRuntime(setup({ propose: () => waiting.promise })),
    )!
    const first = runtime.request('first')
    await expect(runtime.request('second')).rejects.toBeInstanceOf(
      CapabilityRuntimeUsageError,
    )
    expect(runtime.error.value).toBeInstanceOf(CapabilityRuntimeUsageError)
    waiting.resolve(plan)
    expect((await first).status).toBe('pending')
    await expect(runtime.request('third')).rejects.toBeInstanceOf(
      CapabilityRuntimeUsageError,
    )
    const confirmation = runtime.confirm()
    await expect(runtime.confirm()).rejects.toBeInstanceOf(CapabilityRuntimeUsageError)
    expect((await confirmation).status).toBe('completed')
    await expect(runtime.confirm()).rejects.toBeInstanceOf(CapabilityRuntimeUsageError)
    expect(runtime.status.value?.status).toBe('completed')
    scope.stop()
  })

  it('keeps misuse errors distinct from planner outcomes and clears them on retry', async () => {
    const waiting = deferred<unknown>()
    const propose = vi
      .fn()
      .mockImplementationOnce(() => waiting.promise)
      .mockImplementationOnce(async () => plan)
    const scope = effectScope()
    const runtime = scope.run(() => useCapabilityRuntime(setup({ propose })))!

    const first = runtime.request('first')
    await expect(runtime.request('second')).rejects.toThrow(
      'capability runtime action already in progress',
    )
    expect(runtime.error.value).toBeInstanceOf(CapabilityRuntimeUsageError)
    waiting.resolve(Promise.reject(new Error('planner rejected')))
    expect((await first).status).toBe('planner_error')
    expect(runtime.error.value).toBeInstanceOf(CapabilityRuntimeUsageError)
    expect(runtime.busy.value).toBe(false)

    expect((await runtime.request('retry')).status).toBe('pending')
    expect(runtime.error.value).toBeNull()
    await expect(runtime.request('blocked')).rejects.toThrow(
      'resolve or reject the pending plan first',
    )
    expect(runtime.reject().status).toBe('rejected')
    expect(runtime.error.value).toBeNull()
    scope.stop()
  })

  it('preserves guard ordering and error state after scope disposal', async () => {
    const scope = effectScope()
    const runtime = scope.run(() =>
      useCapabilityRuntime(setup({ propose: async () => plan })),
    )!
    expect((await runtime.request('select')).status).toBe('pending')
    scope.stop()

    await expect(runtime.request('again')).rejects.toThrow(
      'resolve or reject the pending plan first',
    )
    await expect(runtime.confirm()).rejects.toThrow(
      'capability runtime scope has been disposed',
    )
    expect(() => runtime.reject()).toThrow('capability runtime scope has been disposed')
    expect(() => runtime.cancel()).toThrow('capability runtime scope has been disposed')
    expect(runtime.error.value).toBeNull()
    expect(runtime.pending.value?.status).toBe('pending')
  })

  it('cancels confirmation before execution without treating it as a rejection', async () => {
    const waiting = deferred<boolean>()
    const execute = vi.fn()
    const options = setup({ propose: async () => plan }, execute)
    options.capabilities[0]!.available = () => waiting.promise
    const scope = effectScope()
    const runtime = scope.run(() => useCapabilityRuntime(options))!
    // Availability must finish once to produce a pending confirmation.
    waiting.resolve(true)
    expect((await runtime.request('select')).status).toBe('pending')
    const confirming = runtime.confirm()
    runtime.cancel()
    expect(await confirming).toMatchObject({
      status: 'failed',
      failed: { reason: 'cancelled' },
    })
    expect(execute).not.toHaveBeenCalled()
    expect(runtime.busy.value).toBe(false)
    scope.stop()
  })
})
