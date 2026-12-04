[English](README.md) · [Русский](README.ru.md)

# @capability-runtime/core

Framework-independent AIReachable runtime. Your application provides a `Planner`,
registered `Capability` functions and a JSON-safe `getContext()`. The planner
proposes JSON; the core validates each step, checks availability/authorization,
pauses for confirmation by default, then invokes only registered host functions.
No DOM automation, model server or application backend is included.

```ts
import { CapabilityRuntime } from '@capability-runtime/core'
import type { Planner } from '@capability-runtime/core'

const planner: Planner = {
  async propose() {
    return { steps: [{ capability: 'counter.add', args: { amount: 1 } }] }
  },
}
let count = 0
const runtime = new CapabilityRuntime({
  planner,
  getContext: () => ({ count }),
  capabilities: [{
    name: 'counter.add',
    description: 'Add a positive integer to the counter',
    parameters: { type: 'object', properties: { amount: { type: 'integer', minimum: 1 } } },
    schema: { parse(value: unknown) {
      if (!value || typeof value !== 'object' || Array.isArray(value) ||
          Object.keys(value).length !== 1 || !('amount' in value) ||
          !Number.isSafeInteger(value.amount) || (value.amount as number) < 1) {
        throw new Error('Invalid amount')
      }
      return { amount: value.amount as number }
    } },
    effect: 'local',
    confirmation: 'none', // Deliberate opt-out; otherwise confirmation is required.
    execute: ({ amount }) => { count += amount },
  }],
})

const result = await runtime.request('Add one')
```

Inspect `result.status` and `completed`/`unattempted`. For `pending`, show the
proposed step and call `runtime.confirm()` or `runtime.reject()`. Failures stop
the plan without undoing completed steps. The application remains responsible
for backend authorization and validation. `Planner` can be implemented with
any model transport; see the [OpenAI-compatible adapter](../provider-openai-compatible/README.md).

**Release candidate, not published.** The package name/scope are provisional.
The source repository's `docs/guide.md` covers the full contracts and limits;
the example above works without repository source files.
