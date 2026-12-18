import { describe, expect, it, vi } from 'vitest'
import {
  CapabilityRuntime,
  errorFromStatus,
  resolveEntity,
  type Capability,
  type ContextEnvelope,
  type StandardSchemaV1,
} from './index.js'

function standardSchema<T>(
  validate: (value: unknown) => value is T,
  jsonSchema: Record<string, unknown>,
): StandardSchemaV1<unknown, T> {
  return {
    '~standard': {
      version: 1,
      vendor: 'conformance-fixture',
      validate(value) {
        return validate(value)
          ? { value }
          : { issues: [{ message: 'redacted fixture failure' }] }
      },
      jsonSchema: {
        input: () => jsonSchema,
        output: () => jsonSchema,
      },
    },
  }
}

const objectInput = standardSchema<{ id: string }>(
  (value): value is { id: string } =>
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    typeof (value as { id?: unknown }).id === 'string',
  {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id'],
    additionalProperties: false,
  },
)
const objectOutput = standardSchema<{ saved: boolean }>(
  (value): value is { saved: boolean } =>
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof (value as { saved?: unknown }).saved === 'boolean',
  {
    type: 'object',
    properties: { saved: { type: 'boolean' } },
    required: ['saved'],
    additionalProperties: false,
  },
)

function fixture(
  capability: Partial<Capability<{ id: string }, { saved: boolean }>> = {},
  permissions: readonly string[] = ['records:write'],
) {
  let context: ContextEnvelope = {
    data: { selected: 'a' },
    revision: '1',
    expiresAt: 10_000,
  }
  let now = 1_000
  const execute = vi.fn(async () => ({ saved: true }))
  const runtime = new CapabilityRuntime({
    planner: {
      propose: async () => ({ steps: [{ capability: 'save', args: { id: 'a' } }] }),
    },
    capabilities: [
      {
        name: 'save',
        description: 'Save a record',
        schema: objectInput,
        resultSchema: objectOutput,
        effect: 'irreversible-write',
        policy: {
          permissions: ['records:write'],
          confirmation: 'required',
          userInteraction: 'required',
        },
        execute,
        ...capability,
      },
    ],
    getContext: () => context.data,
    getContextEnvelope: () => context,
    getPrincipal: () => ({
      id: 'host-user',
      roles: ['editor'],
      permissions,
    }),
    sessionId: 'fixture-session',
    confirmationTtlMs: 100,
    now: () => now,
  })

  return {
    execute,
    runtime,
    setContext(value: ContextEnvelope) {
      context = value
    },
    setNow(value: number) {
      now = value
    },
  }
}

describe('P0 conformance kit', () => {
  it('exports Standard Schema input guidance and validates handler output', async () => {
    const valid = fixture()
    expect(valid.runtime.describe().capabilities[0]?.parameters).toMatchObject({
      type: 'object',
    })
    const prepared = await valid.runtime.submit({
      steps: [{ capability: 'save', args: { id: 'a' } }],
    })
    expect(prepared).toMatchObject({
      status: 'pending',
      previewToken: expect.any(String),
    })
    if (prepared.status !== 'pending') throw new Error('expected pending')

    await expect(
      valid.runtime.commit(prepared.previewToken, 'ui'),
    ).resolves.toMatchObject({
      status: 'completed',
      completed: [{ result: { saved: true } }],
    })

    const invalid = fixture({ execute: async () => ({ saved: 'secret' }) as never })
    const invalidPrepared = await invalid.runtime.request('save')
    if (invalidPrepared.status !== 'pending') throw new Error('expected pending')
    const result = await invalid.runtime.commit(invalidPrepared.previewToken, 'ui')
    expect(result).toMatchObject({
      status: 'failed',
      failed: {
        reason: 'invalid_result',
        outcomeUnknown: true,
        error: { code: 'INVALID_RESULT', outcome: 'unknown' },
      },
    })
    expect(JSON.stringify(result)).not.toContain('secret')
  })

  it('default-denies missing permissions and ignores principal-looking arguments', async () => {
    const denied = fixture(
      {
        policy: {
          permissions: ['admin'],
          confirmation: 'none',
        },
      },
      [],
    )
    const spoofed = await denied.runtime.submit({
      steps: [
        {
          capability: 'save',
          args: {
            id: 'a',
            principal: { id: 'model', permissions: ['admin'] },
          },
        },
      ],
    })
    expect(errorFromStatus(spoofed)).toMatchObject({ code: 'INVALID_ARGUMENT' })
    const result = await denied.runtime.submit({
      steps: [{ capability: 'save', args: { id: 'a' } }],
    })
    expect(errorFromStatus(result)).toMatchObject({ code: 'DENIED' })
    expect(denied.execute).not.toHaveBeenCalled()
  })

  it('rejects programmatic user approval, expiry, replay and concurrent commit', async () => {
    const programmatic = fixture()
    const prepared = await programmatic.runtime.request('save')
    if (prepared.status !== 'pending') throw new Error('expected pending')
    expect(
      await programmatic.runtime.commit(prepared.previewToken, 'programmatic'),
    ).toMatchObject({
      status: 'failed',
      failed: { error: { code: 'INVALID_CONFIRMATION' } },
    })

    const expired = fixture()
    const expiring = await expired.runtime.request('save')
    if (expiring.status !== 'pending') throw new Error('expected pending')
    expired.setNow(expiring.expiresAt!)
    expect(await expired.runtime.commit(expiring.previewToken, 'ui')).toMatchObject({
      status: 'failed',
      failed: { error: { code: 'CONFIRMATION_EXPIRED' } },
    })

    let release!: () => void
    const waiting = new Promise<void>((resolve) => {
      release = resolve
    })
    const concurrent = fixture({
      execute: async () => {
        await waiting
        return { saved: true }
      },
    })
    const pending = await concurrent.runtime.request('save')
    if (pending.status !== 'pending') throw new Error('expected pending')
    const first = concurrent.runtime.commit(pending.previewToken, 'ui')
    expect(await concurrent.runtime.commit(pending.previewToken, 'ui')).toMatchObject({
      status: 'failed',
      failed: { error: { code: 'INVALID_CONFIRMATION' } },
    })
    release()
    await expect(first).resolves.toMatchObject({ status: 'completed' })
    expect(await concurrent.runtime.commit(pending.previewToken, 'ui')).toMatchObject({
      failed: { error: { code: 'INVALID_CONFIRMATION' } },
    })
  })

  it('rechecks context revision and preconditions immediately before execution', async () => {
    const runtime = fixture({
      precondition: (_args, context) =>
        (context.data as { selected?: string }).selected === 'a',
    })
    const pending = await runtime.runtime.request('save')
    if (pending.status !== 'pending') throw new Error('expected pending')
    runtime.setContext({
      data: { selected: 'b' },
      revision: '2',
      expiresAt: 10_000,
    })

    expect(await runtime.runtime.commit(pending.previewToken, 'ui')).toMatchObject({
      status: 'failed',
      failed: { error: { code: 'STALE_CONTEXT' } },
    })
    expect(runtime.execute).not.toHaveBeenCalled()
  })

  it('never chooses an ambiguous entity and reports partial plans', async () => {
    expect(resolveEntity([{ id: 'a' }, { id: 'b' }])).toEqual({
      status: 'ambiguous',
      candidates: [{ id: 'a' }, { id: 'b' }],
    })
    expect(resolveEntity([], { expected: '1', current: '2' })).toEqual({
      status: 'stale',
    })

    const runtime = fixture({
      policy: { permissions: ['records:write'], confirmation: 'none' },
    })
    const result = await runtime.runtime.submit({
      steps: [
        { capability: 'save', args: { id: 'a' } },
        { capability: 'save', args: { id: 2 } },
      ],
    })
    expect(result).toMatchObject({
      status: 'failed',
      completed: [{ index: 0 }],
      failed: { index: 1, error: { code: 'INVALID_ARGUMENT' } },
    })
  })

  it('uses stable not-found errors for unknown capabilities', async () => {
    const runtime = fixture()
    const result = await runtime.runtime.prepare({
      steps: [{ capability: 'missing', args: {} }],
    })

    expect(errorFromStatus(result)).toMatchObject({
      code: 'CAPABILITY_NOT_FOUND',
      outcome: 'not_started',
    })
  })

  it('refuses to disable confirmation for critical or user-interactive actions', () => {
    expect(() =>
      fixture({
        risk: 'critical',
        policy: { confirmation: 'none' },
      }),
    ).toThrow('require confirmation')
    expect(() =>
      fixture({
        policy: {
          confirmation: 'none',
          userInteraction: 'required',
        },
      }),
    ).toThrow('require confirmation')
  })

  it('fails explicitly when a Standard Schema input cannot be exported', () => {
    const withoutJsonSchema: StandardSchemaV1<unknown, { id: string }> = {
      '~standard': {
        version: 1,
        vendor: 'fixture-without-json-schema',
        validate: objectInput['~standard'].validate,
      },
    }

    expect(() => fixture({ schema: withoutJsonSchema })).toThrow(
      'JSON Schema converter or explicit parameters',
    )
  })
})
