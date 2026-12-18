import { createCapabilityBuilder, defineCapability } from '@aireachable/core'
import type { Planner } from '@aireachable/core'
import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'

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

  function addToCounter({ amount }: { amount: number }) {
    state.count += amount
  }

  function canAdd({ amount }: { amount: number }) {
    return Number.isSafeInteger(state.count + amount)
  }

  function getContext() {
    return { count: state.count } // Fresh plain data, not a reactive proxy.
  }

  const add = defineCapability({
    name: 'counter.add',
    description: 'Add a positive integer to the counter',
    args: { amount: { type: 'integer', minimum: 1 } },
    effect: 'reversible-write',
    execute: addToCounter,
    confirmation: 'none', // Explicit opt-out for this reversible local demo action.
    available: canAdd,
  })

  const runtime = createCapabilityBuilder(planning).add(add).build(getContext)

  return { state, runtime }
}
