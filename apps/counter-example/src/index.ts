import { CapabilityRuntime } from '@capability-runtime/core'
import type { Capability, Planner } from '@capability-runtime/core'

// A deterministic planner makes the example run without a model or network.
// In a real app replace this with an OpenAI-compatible provider (see the guide).
const planner: Planner = {
  async propose() {
    return { steps: [{ capability: 'counter.add', args: { amount: 2 } }] }
  },
}

export function createCounter(planning: Planner = planner) {
  const state = { count: 0 }

  const add: Capability<{ amount: number }> = {
    name: 'counter.add',
    description: 'Add a positive integer to the counter',
    parameters: {
      type: 'object', additionalProperties: false, required: ['amount'],
      properties: { amount: { type: 'integer', minimum: 1 } },
    },
    schema: {
      parse(input: unknown) {
        if (!input || typeof input !== 'object' || Array.isArray(input) ||
            Object.keys(input).length !== 1 || !Object.hasOwn(input, 'amount')) {
          throw new Error('Expected exactly { amount }')
        }
        const amount = (input as { amount: unknown }).amount
        if (!Number.isSafeInteger(amount) || (amount as number) < 1) {
          throw new Error('Amount must be a positive safe integer')
        }
        return { amount: amount as number }
      },
    },
    effect: 'local',
    confirmation: 'none', // Explicit opt-out for this purely local action.
    available: ({ amount }) => Number.isSafeInteger(state.count + amount),
    execute: ({ amount }) => { state.count += amount },
  }

  const runtime = new CapabilityRuntime({
    planner: planning,
    capabilities: [add],
    getContext: () => ({ count: state.count }), // Fresh plain data, not a reactive proxy.
  })

  return { state, runtime }
}
