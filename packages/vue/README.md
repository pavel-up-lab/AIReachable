[English](README.md) · [Русский](README.ru.md)

# @aireachable/vue

Headless Vue 3.5+ adapter for `@aireachable/core`. It exposes plan outcomes as refs; your registered functions still update your application's state. No components, DOM automation, router or model endpoint are provided.

> Version `0.2.0` is published. This is the self-contained adapter reference; the repository's `docs/guide.md` covers full integration.

## Use in component setup

```ts
import { reactive } from 'vue'
import { useCapabilityRuntime } from '@aireachable/vue'

const state = reactive({ count: 0 })
// Provide an app-owned Planner, e.g. the OpenAI-compatible provider.
const planner = { propose: async () => ({ steps: [{ capability: 'counter.add', args: { amount: 1 } }] }) }
const assistant = useCapabilityRuntime({
  planner,
  capabilities: [{
    name: 'counter.add',
    description: 'Add a positive integer to the counter',
    effect: 'local' as const,
    confirmation: 'none' as const, // Deliberate opt-out.
    schema: { parse(input: unknown) {
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          Object.keys(input).length !== 1 || !Object.hasOwn(input, 'amount') ||
          !Number.isSafeInteger(input.amount) || (input.amount as number) < 1) {
        throw new Error('Invalid amount')
      }
      return { amount: input.amount as number }
    } },
    execute: ({ amount }: { amount: number }) => { state.count += amount },
  }],
  getContext: () => ({ count: state.count }), // Plain copy, not a reactive proxy.
})

const result = await assistant.request('Add one')
// Vue renders state.count; result.status is the core outcome.
```

In real components call `useCapabilityRuntime()` inside `setup`, then invoke `request()` from a user event handler. For backend writes, omit `confirmation: 'none'` and render a confirmation UI when `assistant.pending.value` is not null; call `assistant.confirm()` only on approval, otherwise `assistant.reject()`. Never auto-confirm a backend effect. Model configuration and credentials are owned by the application, not this adapter. The `pending` helper is available in `0.2.0`; `0.1.0` users can inspect `status`.

## Public exports and lifecycle

`useCapabilityRuntime(options: RuntimeOptions)` returns `CapabilityRuntimeComposable`:

| Member | Contract |
| --- | --- |
| `status` | Readonly shallow ref, initially `null`; then the latest `RuntimeStatus` (including `pending` and `failed`). |
| `pending` | Readonly computed ref containing the pending confirmation status or `null`. Render its `pending.step` and `effect`, then confirm or reject on a user action; never auto-confirm. |
| `busy` | Readonly shallow boolean ref for an active `request` or `confirm`. |
| `error` | Readonly shallow ref holding a **thrown** `Error` or `null`. Core outcomes such as `failed` are in `status`, not `error`. |
| `request(instruction, options?)` | `Promise<RuntimeStatus>`; pass `{ includeDescription: true }` to ask the planner for a description of this request. Cannot start while another call is active or a plan waits for confirmation. |
| `confirm()` | `Promise<RuntimeStatus>`; resumes a `pending` plan and may yield another `pending`. |
| `reject()` | `RuntimeStatus`; declines the pending step. |
| `cancel()` | Aborts the active request/confirmation; does **not** decline a pending plan (use `reject()`). |

Each invocation creates an independent core runtime. If called in a Vue effect scope / component setup, scope disposal aborts active work and prevents later reactive updates. Outside a scope, cancel outstanding work yourself. Invalid action timing or use after disposal throws `CapabilityRuntimeUsageError` (also exported); errors from other thrown causes are exposed in `error` and rethrown. Abort is cooperative: it cannot interrupt a running host `execute` or undo previous effects. Inspect `result.completed` on partial failures rather than assuming atomic behavior.

`RuntimeOptions` and `RuntimeStatus` types are re-exported from core. For capability contracts, result variants, confirmation and limits, consult the README shipped with `@aireachable/core`.
