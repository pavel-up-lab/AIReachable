[English](README.md) · [Русский](README.ru.md)

# Vue adapter for capability runtime

Headless Vue 3.5+ composable for `@capability-runtime/core`. Import from
`@capability-runtime/vue` (not `@intentui`, which collides with an existing name).
The host supplies globally available capabilities, a planner and context; this
package does not depend on a router, DOM, or any particular application.

```ts
import { computed, reactive } from 'vue'
import { useCapabilityRuntime } from '@capability-runtime/vue'

const state = reactive({ selectedId: 'item-1' })
const planner = { propose: async () => ({ steps: [] }) }
const capabilities = [{
  name: 'items.select',
  description: 'Select an item',
  effect: 'local' as const,
  confirmation: 'required' as const,
  schema: { parse: (value: unknown) => value },
  execute: async (_args: unknown) => { /* host action */ },
}]

const runtime = useCapabilityRuntime({
  planner,
  capabilities,
  // Create plain JSON-safe data on every call. Never return Vue reactive
  // proxies (even nested ones), functions, cycles, or class instances.
  getContext: () => ({ selectedId: state.selectedId }),
})

const needsConfirmation = computed(() => runtime.status.value?.status === 'pending')
await runtime.request('Select an item')
if (needsConfirmation.value) await runtime.confirm() // or runtime.reject()
```

`status`, `busy` and `error` are readonly shallow refs. Each call creates an
independent core runtime. A pending plan requires `confirm()` or `reject()`
before another request. `request()` returns the core outcome unchanged, including
`no_changes`, `pending`, and `failed`; invalid action timing throws
`CapabilityRuntimeUsageError`, separate from outcome statuses. `error` captures
thrown errors and clears at the start of the next valid action.

`cancel()` aborts an in-flight action (it does not reject a pending confirmation).
When called within a Vue effect scope / component setup, disposal aborts the
active action and suppresses later reactive updates. Outside a scope, manage
in-flight actions yourself with `cancel()`. Abort is cooperative: it does **not**
undo any side effects already performed, interrupt an executing capability,
or guarantee an atomic outcome. The returned core result may be `failed` with
completed steps; inspect it rather than assuming cancellation rolls work back.
