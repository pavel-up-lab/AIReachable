import { CapabilityRuntime } from '@capability-runtime/core'
import type { Capability, Planner } from '@capability-runtime/core'
import { createOpenAICompatibleProvider } from '@capability-runtime/provider-openai-compatible'

// One place to choose where planning requests go. This endpoint must already
// exist; AIReachable does not start a model server or provide API credentials.
export const MODEL_ENDPOINT = 'http://127.0.0.1:8080/v1'
export const MODEL_NAME = 'qwen3.8-flash-next-q2_0'
export const COUNTER_REQUEST = 'Add two to the counter'

// Offline mode for tests and a quick smoke check.
const offlinePlanner: Planner = {
  async propose() {
    return { steps: [{ capability: 'counter.add', args: { amount: 2 } }] }
  },
}

export function createModelPlanner(): Planner {
  return createOpenAICompatibleProvider({ baseUrl: MODEL_ENDPOINT, model: MODEL_NAME })
}

export function createCounter(planning: Planner = offlinePlanner) {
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
