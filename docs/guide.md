[English](guide.md) · [Русский](guide.ru.md)

# Integrating AIReachable

> `@aireachable/core` and `@aireachable/vue` are published at `0.2.0`; OpenAI-compatible provider `0.2.0` is prepared for publication. The AIReachable brand has not been legally cleared. Examples run in this workspace; requires Node.js 22.

AIReachable has three optional layers: [core](../packages/core/README.md) runs registered functions and validates proposals; the [OpenAI-compatible provider](../packages/provider-openai-compatible/README.md) is one implementation of the planner interface; the [Vue adapter](../packages/vue/README.md) mirrors status as reactive refs. Your application owns state, routing, network effects, permissions and the model endpoint. There is no DOM discovery, model server or backend inside the library.

## 1. Register application functions

The host, not the model, decides which operations exist. For a minimal framework-free counter:

```ts
import { CapabilityRuntime } from '@aireachable/core'
import type { Capability, Planner } from '@aireachable/core'

let count = 0
const add: Capability<{ amount: number }> = {
  name: 'counter.add',
  description: 'Add a positive integer to the counter',
  parameters: {
    type: 'object', additionalProperties: false, required: ['amount'],
    properties: { amount: { type: 'integer', minimum: 1 } },
  },
  schema: { parse(input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).length !== 1 || !Object.hasOwn(input, 'amount')) {
      throw new Error('Expected exactly { amount }')
    }
    const amount = (input as { amount: unknown }).amount
    if (!Number.isSafeInteger(amount) || (amount as number) < 1) {
      throw new Error('Expected a positive safe integer')
    }
    return { amount: amount as number }
  } },
  effect: 'local',
  confirmation: 'none', // Explicit opt-out; confirmation is required by default.
  available: ({ amount }) => Number.isSafeInteger(count + amount),
  execute: ({ amount }) => { count += amount },
}
```

`description` and `parameters` help the planner choose an action and arguments. **Only `schema.parse` validates args**: it must reject coercion, defaults and unknown fields and return JSON-safe data matching the proposed args. `available` checks live preconditions; optional `authorize` checks permissions (including again after confirmation). An `effect: 'backend'` action, including autosave, should normally keep the default confirmation. The application must enforce permissions again on its backend.

## 2. Supply a planner and context

For an offline check, supply a deterministic planner; a model is not required by core:

```ts
const planner: Planner = {
  async propose() {
    return { steps: [{ capability: 'counter.add', args: { amount: 2 } }] }
  },
}

const runtime = new CapabilityRuntime({
  planner,
  capabilities: [add],
  getContext: () => ({ count }), // Fresh plain JSON data, not a reactive proxy.
})

const result = await runtime.request('Add two')
console.log(result.status, count) // completed 2
```

Prefer a fluent form? The optional `defineCapability` and
`createCapabilityBuilder` helpers in the [core reference](../packages/core/README.md)
assemble these same inputs without weakening validation or confirmation.

The executable counter is [`examples/counter`](../examples/counter/README.md); to run its offline mode from the repo root, use `corepack pnpm install --frozen-lockfile`, `corepack pnpm build`, then `corepack pnpm --filter @aireachable/example-counter start`.

For a real model, replace `planner` with an application-configured provider:

```ts
import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'

const modelPlanner = createOpenAICompatibleProvider({
  baseUrl: '/api/llm/v1', // Your application-owned same-origin proxy.
  model: 'your-model-name',
})
```

Construct a new `CapabilityRuntime({ planner: modelPlanner, capabilities: [add], getContext: () => ({ count }) })` instead of reusing the offline runtime. The library does not choose a server or model. Production credentials belong on an application-owned backend, never in the browser bundle. The [provider reference](../packages/provider-openai-compatible/README.md) covers the exact HTTP contract, size limits and timeout. For a local-model smoke check run `corepack pnpm counter:model` after starting the model server described in [`examples/counter`](../examples/counter/README.md).

## 3. Handle outcomes and confirmation

For an action that requires confirmation, show the proposal before invoking it. The following backend capability is a **fragment**, not part of the runnable counter; your app supplies `api` and `canSave`:

```ts
const save: Capability<{ amount: number }> = {
  name: 'counter.save',
  description: 'Save the counter through the application backend',
  parameters: add.parameters,
  schema: add.schema,
  effect: 'backend', // No confirmation override: pauses by default.
  authorize: () => canSave(), // Defined by the application.
  execute: ({ amount }) => api.saveCounter(amount),
}
const runtimeWithSave = new CapabilityRuntime({
  planner: modelPlanner, capabilities: [add, save], getContext: () => ({ count }),
})
```

With `save` registered in a **new runtime** with `[add, save]` and a model planner that can propose it, your app handles the result like this (`askUserToConfirm` is your UI, not part of the library):

```ts
const outcome = await runtimeWithSave.request('Save the counter')
if (outcome.status === 'pending') {
  // Show outcome.pending.step and outcome.effect to the user first.
  const approved = await askUserToConfirm(outcome.pending.step)
  const next = approved ? await runtimeWithSave.confirm() : runtimeWithSave.reject()
  // Inspect next.status; another confirmation or a partial failure is possible.
}
```

One pending plan exists per runtime. If a plan fails, `completed` records earlier successful steps; the failed step and `unattempted` identify where it stopped. There is no rollback, guaranteed retry or idempotency. Check actual backend state before retrying an operation with `outcomeUnknown: true`. See the [core reference](../packages/core/README.md) for all statuses, failure reasons and call timing.

## What the model actually sees

At request time, core sends the planner the instruction, **all** registered `name`/`description`/optional `parameters`, and a fresh `getContext()` result. For example, “open Atlas” may map to a registered `project.navigate` action when the context includes `{ id: 'atlas', name: 'Atlas launch' }`. The model does **not** receive your DOM, components, `schema.parse`, `available`, `authorize` or `execute`. It proposes the **whole sequence once**; core refreshes context and checks each step before invocation, but does not ask the model to replan between steps. Selection and identifier resolution are not guaranteed.

For the OpenAI-compatible provider, `messages[1].content` is a JSON **string** containing `{ instruction, capabilities, context }`, not a nested object. The system prompt requests only `{"steps":[{"capability":"name","args":{}}]}` (or `{"steps":[]}`). The endpoint sees the data you supply; keep descriptions and context minimal and free of secrets. Its parsed JSON proposal is untrusted: the core rejects unknown names and invalid args. The provider does not use tool/function calling. More transport detail is in its [package reference](../packages/provider-openai-compatible/README.md).

## Vue and boundaries

To render results in Vue, pass the **same** `{ planner, capabilities, getContext }` options to `useCapabilityRuntime()` inside component setup. Its `status`, `busy` and `error` are readonly shallow refs; its methods forward the core outcomes. See the [Vue reference](../packages/vue/README.md) for cancellation and scope disposal.

The playground is a **consumer**, not part of the library; it uses synthetic project data and a loopback-only Vite proxy for local models, while other endpoints entered on the page connect directly from the browser (CORS required). See [playground setup](../apps/playground/README.md). For architectural decisions use [package boundaries](architecture/package-boundaries.md); for checks before any actual npm release use the [release checklist](release-checklist.md).
