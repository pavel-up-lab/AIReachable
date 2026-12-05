import { describe, expect, it } from 'vitest'
import { CapabilityRuntime, type Capability } from '../index.js'

const planner = { propose: async () => ({ steps: [] }) }
const valid: Capability = {
  name: 'note.open',
  description: 'Open a note',
  effect: 'local',
  schema: { parse: (value: unknown) => value },
  execute: () => {},
}

function register(capability: unknown) {
  return new CapabilityRuntime({
    planner,
    getContext: () => ({}),
    capabilities: [capability as Capability],
  })
}

describe('registration errors', () => {
  it.each([
    [{ ...valid, name: 'constructor.open' }, 'name'],
    [{ ...valid, description: '' }, 'description'],
    [{ ...valid, effect: 'remote' }, 'effect'],
    [{ ...valid, schema: {} }, 'schema.parse'],
    [{ ...valid, execute: null }, 'execute'],
    [{ ...valid, available: true }, 'available'],
    [{ ...valid, authorize: true }, 'authorize'],
    [{ ...valid, confirmation: 'optional' }, 'confirmation'],
  ])('identifies invalid developer field %s', (capability, field) => {
    expect(() => register(capability)).toThrow(
      `invalid capability declaration: ${field}`,
    )
  })

  it('identifies duplicate registration without changing the model-facing result', () => {
    expect(
      () =>
        new CapabilityRuntime({
          planner,
          getContext: () => ({}),
          capabilities: [valid, valid],
        }),
    ).toThrow('invalid capability declaration: duplicate name "note.open"')
  })

  it('does not expose malformed model proposals as developer diagnostics', async () => {
    const runtime = new CapabilityRuntime({
      planner: {
        propose: async () => ({ steps: [{ capability: 'not.registered', args: {} }] }),
      },
      getContext: () => ({}),
      capabilities: [valid],
    })
    expect(await runtime.request('Open')).toMatchObject({ status: 'invalid_plan' })
  })
})
