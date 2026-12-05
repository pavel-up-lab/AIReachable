import { describe, expect, it, vi } from 'vitest'
import { createCapabilityBuilder, defineArguments, defineCapability } from '../index.js'

describe('shared strict arguments', () => {
  const args = defineArguments({
    id: { type: 'string', minLength: 1 },
    count: { type: 'integer', minimum: 1, maximum: 3 },
    visible: { type: 'boolean' },
  })

  it('uses the same rules in guidance and parsing without coercion or extra keys', () => {
    expect(args.parameters).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['id', 'count', 'visible'],
      properties: { count: { type: 'integer', minimum: 1, maximum: 3 } },
    })
    expect(args.schema.parse({ id: 'a', count: 2, visible: true })).toEqual({
      id: 'a',
      count: 2,
      visible: true,
    })
    for (const bad of [
      { id: '', count: 2, visible: true },
      { id: 'a', count: 0, visible: true },
      { id: 'a', count: 4, visible: true },
      { id: 'a', count: 1.5, visible: true },
      { id: 'a', count: '2', visible: true },
      { id: 'a', count: 2, visible: true, extra: 1 },
      { id: 'a', count: 2 },
    ])
      expect(() => args.schema.parse(bad)).toThrow()
  })

  it('exposes generated guidance and inferred arguments to a runtime', async () => {
    let seen: unknown
    const runtime = createCapabilityBuilder({
      propose: async (request) => {
        seen = request.capabilities[0]?.parameters
        return {
          steps: [
            { capability: 'item.show', args: { id: 'a', count: 2, visible: true } },
          ],
        }
      },
    })
      .add(
        defineCapability(
          'item.show',
          'Show an item',
          args,
          'local',
          ({ count, visible }) => {
            expect(count).toBe(2)
            expect(visible).toBe(true)
          },
          { confirmation: 'none' },
        ),
      )
      .build(() => ({}))
    expect(await runtime.request('Show item')).toMatchObject({ status: 'completed' })
    expect(seen).toEqual(args.parameters)
  })

  it('rejects invalid shapes rather than silently generating misleading guidance', () => {
    expect(() =>
      defineArguments({ id: { type: 'integer', minimum: 3, maximum: 1 } }),
    ).toThrow('args.id.minimum: cannot exceed maximum')
    expect(() =>
      defineArguments(Object.fromEntries([['__proto__', { type: 'string' }]])),
    ).toThrow('args.__proto__: invalid field name')
    expect(() =>
      defineArguments(Object.fromEntries([['constructor', { type: 'string' }]])),
    ).toThrow('args.constructor: invalid field name')
    expect(() => defineArguments({ id: { type: 'string', minLength: -1 } })).toThrow(
      'args.id.minLength',
    )
    expect(() =>
      defineArguments({ amount: { type: 'integer', minimum: 1.5 } }),
    ).toThrow('args.amount.minimum')
    expect(() =>
      defineArguments({
        amount: { type: 'integer', maximum: Number.POSITIVE_INFINITY },
      }),
    ).toThrow('args.amount.maximum')
    expect(() =>
      defineArguments({ id: { type: 'string', minimum: 1 } } as never),
    ).toThrow('args.id.minimum: unsupported option')
    expect(() =>
      defineArguments({ child: { type: 'object', properties: {} } }),
    ).toThrow('args.child.properties: at least one field is required')
    expect(() =>
      defineArguments({ list: { type: 'array', items: {} } } as never),
    ).toThrow(
      'args.list.items.type: expected string, boolean, integer, object or array',
    )
    expect(() => defineArguments({})).toThrow('args: at least one field is required')
  })

  it('validates nested objects and arrays from the same guidance, with inferred callback types', async () => {
    const shape = {
      note: {
        type: 'object',
        properties: {
          id: { type: 'string', minLength: 1 },
          tags: {
            type: 'array',
            items: { type: 'string', minLength: 1 },
            minItems: 1,
            maxItems: 3,
          },
        },
      },
      changes: {
        type: 'array',
        items: {
          type: 'object',
          properties: { title: { type: 'string' }, enabled: { type: 'boolean' } },
        },
        maxItems: 2,
      },
    } as const
    const expected = {
      note: { id: 'n1', tags: ['review'] },
      changes: [{ title: 'Ship', enabled: true }],
    }
    let guidance: unknown
    let executed: unknown
    const runtime = createCapabilityBuilder({
      propose: async ({ capabilities }) => {
        guidance = capabilities[0]?.parameters
        return { steps: [{ capability: 'note.update', args: expected }] }
      },
    })
      .add(
        defineCapability({
          name: 'note.update',
          description: 'Update a note',
          args: shape,
          effect: 'local',
          confirmation: 'none',
          execute: ({ note, changes }) => {
            const id: string = note.id
            const tag: string = note.tags[0]!
            const enabled: boolean = changes[0]!.enabled
            executed = { id, tag, enabled }
          },
        }),
      )
      .build(() => ({}))
    expect(await runtime.request('Update')).toMatchObject({ status: 'completed' })
    expect(executed).toEqual({ id: 'n1', tag: 'review', enabled: true })
    expect(guidance).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['note', 'changes'],
      properties: {
        note: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'tags'],
          properties: {
            tags: {
              type: 'array',
              minItems: 1,
              maxItems: 3,
              items: { type: 'string' },
            },
          },
        },
        changes: {
          type: 'array',
          maxItems: 2,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['title', 'enabled'],
          },
        },
      },
    })

    const { schema } = defineArguments(shape)
    for (const bad of [
      { ...expected, note: { id: 'n1', tags: [] } },
      { ...expected, note: { id: 'n1', tags: ['review'], unexpected: true } },
      { ...expected, note: { id: 'n1', tags: [1] } },
      { ...expected, changes: [{ title: 'Ship', enabled: 'true' }] },
      { ...expected, changes: [{ title: 'Ship', enabled: true, extra: 1 }] },
      {
        ...expected,
        changes: [
          { title: 'a', enabled: true },
          { title: 'b', enabled: false },
          { title: 'c', enabled: true },
        ],
      },
    ])
      expect(() => schema.parse(bad)).toThrow('invalid arguments')
  })

  it('rejects invalid nested definitions and cycles at definition time', () => {
    expect(() =>
      defineArguments({
        note: {
          type: 'object',
          properties: {
            tags: {
              type: 'array',
              items: { type: 'boolean' },
              minItems: 3,
              maxItems: 2,
            },
          },
        },
      }),
    ).toThrow('args.note.properties.tags.minItems: cannot exceed maxItems')
    expect(() => defineArguments({ list: { type: 'array' } } as never)).toThrow(
      'args.list.items: required',
    )
    const cycle: Record<string, unknown> = { type: 'object' }
    cycle.properties = { child: cycle }
    expect(() => defineArguments({ root: cycle } as never)).toThrow(
      'args.root.properties.child: cyclic argument shape',
    )
  })

  it('keeps parser and planner guidance aligned after callers mutate the shape or returned parameters', () => {
    const shape = {
      note: {
        type: 'object',
        properties: {
          tags: { type: 'array', items: { type: 'string', minLength: 2 }, maxItems: 2 },
        },
      },
    } as const
    const args = defineArguments(shape)
    ;(shape.note.properties.tags.items as { minLength: number }).minLength = 0
    ;(shape.note.properties.tags as { maxItems: number }).maxItems = 10
    const guidance = args.parameters as {
      properties: {
        note: {
          properties: {
            tags: { items: { minLength: number }; maxItems: number }
          }
        }
      }
    }
    expect(() => {
      guidance.properties.note.properties.tags.items.minLength = 0
    }).toThrow()
    expect(() => {
      guidance.properties.note.properties.tags.maxItems = 10
    }).toThrow()
    expect(args.schema.parse({ note: { tags: ['ab', 'cd'] } })).toEqual({
      note: { tags: ['ab', 'cd'] },
    })
    expect(() => args.schema.parse({ note: { tags: ['a'] } })).toThrow(
      'invalid arguments',
    )
    expect(() => args.schema.parse({ note: { tags: ['ab', 'cd', 'ef'] } })).toThrow(
      'invalid arguments',
    )
  })

  it('limits shape depth and size, rejecting dangerous nested keys', () => {
    let nested: unknown = { type: 'string' }
    for (let index = 0; index < 18; index++) nested = { type: 'array', items: nested }
    expect(() => defineArguments({ value: nested } as never)).toThrow(
      'shape depth limit',
    )

    const many = Object.fromEntries(
      Array.from({ length: 1025 }, (_, index) => [
        `field${index}`,
        { type: 'boolean' },
      ]),
    )
    expect(() => defineArguments(many as never)).toThrow('shape size limit')
    const unsafe = Object.fromEntries([['constructor', { type: 'string' }]])
    expect(() =>
      defineArguments({
        note: { type: 'object', properties: unsafe },
      } as never),
    ).toThrow('args.note.properties.constructor: invalid field name')
  })

  it('rejects inaccessible and exotic declarations instead of inspecting them later', () => {
    const descriptor = { type: 'string' }
    Object.defineProperty(descriptor, 'minLength', {
      get() {
        throw new Error('getter should not run')
      },
      enumerable: true,
    })
    expect(() => defineArguments({ value: descriptor } as never)).toThrow(
      'args.value.minLength: unsupported option',
    )
    const hiddenShape = Object.create(null) as Record<string, unknown>
    Object.defineProperty(hiddenShape, 'value', { value: { type: 'string' } })
    const args = defineArguments(hiddenShape as never)
    expect(args.parameters).toMatchObject({ required: ['value'] })
    expect(args.schema.parse({ value: 'ready' })).toEqual({ value: 'ready' })
    expect(() =>
      defineArguments({
        value: Object.assign(new Date(), { type: 'string' }),
      } as never),
    ).toThrow('args.value: expected an object')
  })

  it('keeps malformed model arguments generic at runtime', async () => {
    const execute = vi.fn()
    const runtime = createCapabilityBuilder({
      propose: async () => ({
        steps: [
          {
            capability: 'note.update',
            args: {
              note: { tags: ['ok'], extra: 'untrusted detail' },
            },
          },
        ],
      }),
    })
      .add(
        defineCapability({
          name: 'note.update',
          description: 'Update note',
          args: {
            note: {
              type: 'object',
              properties: {
                tags: { type: 'array', items: { type: 'string' } },
              },
            },
          },
          effect: 'local',
          confirmation: 'none',
          execute,
        }),
      )
      .build(() => ({}))
    expect(await runtime.request('Update')).toMatchObject({
      status: 'failed',
      failed: { reason: 'invalid_args' },
    })
    expect(execute).not.toHaveBeenCalled()
  })
})
