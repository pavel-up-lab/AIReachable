[English](README.md) · [Русский](README.ru.md)

# @capability-runtime/core

Framework-independent AIReachable runtime. Your application registers functions and supplies a `Planner`; the core validates the proposed JSON plan and calls only those functions. No model transport, DOM handling, router or backend is included.

> **Not published.** The package name/scope are provisional; this README is packaged with the release candidate. The source repository's `docs/guide.md` has a step-by-step walkthrough (not bundled into the tarball). The reference below stands alone in a package.

## Public exports

From `@capability-runtime/core`: `CapabilityRuntime` and the TypeScript types `Capability<T>`, `Planner`, `PlanRequest`, `RuntimeOptions`, `RuntimeStatus`, `Step`, `CompletedStep`, `FailedStep`. Internal subpaths are **not** public exports.

```ts
import { CapabilityRuntime } from '@capability-runtime/core'
import type { Capability, Planner } from '@capability-runtime/core'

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
  confirmation: 'none', // Deliberate opt-out.
  available: ({ amount }) => Number.isSafeInteger(count + amount),
  execute: ({ amount }) => { count += amount },
}

const planner: Planner = {
  async propose() {
    return { steps: [{ capability: 'counter.add', args: { amount: 2 } }] }
  },
}
const runtime = new CapabilityRuntime({
  planner, capabilities: [add],
  getContext: () => ({ count }),
})
const result = await runtime.request('Add two')
console.log(result.status, count) // completed 2
```

The planner above is deterministic; supply any object satisfying `Planner` for a model. `getContext()` must return fresh, plain JSON-safe data, not a Vue proxy or secrets. Registration is global to the runtime instance; an unavailable action can still appear in the model's catalog.

## Contracts

| API | Behavior |
| --- | --- |
| `new CapabilityRuntime({ planner, capabilities, getContext })` | Validates capability names, uniqueness, effects and public guidance. A runtime can hold one pending plan. |
| `request(instruction, signal?)` | Takes a context snapshot, awaits the planner, rejects a stale context, then runs steps until completion, confirmation or failure. Returns `Promise<RuntimeStatus>`. A concurrent request or unresolved pending plan **throws**. |
| `confirm(signal?)` | Resumes the pending step. Rechecks context, arguments, `available` and `authorize`; may return another `pending`. Without a pending plan (or while busy) **throws**. |
| `reject()` | Ends the pending plan with `rejected` and reports completed/remaining steps. Without a pending plan (or while busy) **throws**. |
| `Planner.propose({ instruction, capabilities, context, signal? })` | Returns `Promise<unknown>`: untrusted `{ steps: [{ capability: 'name', args: { /* ... */ } }] }` or `{ steps: [] }`. The planner receives only public name/description/optional parameters plus context, not executable callbacks. |

`Capability<T>` fields:

| Field | Contract |
| --- | --- |
| `name` | Unique identifier, 1–128 characters; Latin letter first, then letters/digits/`.`/`_`/`-`. Path segments `__proto__`, `prototype`, `constructor` are rejected. |
| `description` | Nonempty, natural-language planner guidance. Describe purpose and consequences. Do not include secrets. |
| `parameters?` | JSON-safe hint for planner arguments (commonly JSON Schema-shaped). **Not** enforced by core; keep it consistent with `schema.parse`. |
| `schema.parse(input)` | Host parser. Must reject invalid arguments and return JSON-safe data with the **same JSON representation** as the proposed args; coercion, inserting defaults and changing fields fail. Called again on confirmation. |
| `available?(args)` | Live precondition; only `true` permits execution. Receives a detached copy. |
| `authorize?(args)` | Live host permission check; only `true` permits execution. Receives a detached copy; rechecked after confirmation. The backend must enforce permissions independently. |
| `execute(args)` | Host function; may be async. Its return value is not part of the status. Errors stop the plan and the outcome of an external effect may be unknown. |
| `effect` | Required `'local'`, `'backend'` or `'unknown'`; appears in `pending` for display. The app must classify effects honestly. |
| `confirmation?` | `'required'` or `'none'`; **omitting it requires confirmation for every action**, even local ones. For backend writes/autosave do not opt out unless explicitly intended. |

`getContext()` is called again while planning, between steps and after confirmation. It must return plain JSON-safe data; no functions, dates, classes, accessors, cycles, reactive proxies or sensitive data. It is not a permission source. Context equality uses serialized snapshots: a state change restored to the same snapshot is not detectable. Model proposals are validated **step by step**, not re-planned after each execution.

## Results

Always switch on `result.status`:

| Status | Meaning |
| --- | --- |
| `completed` | All steps ran; `completed` lists them, `unattempted` is empty. |
| `no_changes` | Planner returned `{ steps: [] }`. |
| `pending` | Show `pending.step`, `effect`, `plan`, `completed` and `unattempted`; wait for user approval before `confirm()` or call `reject()`. |
| `rejected` | `declined` was not run; `completed` remains applied, `unattempted` includes the declined step. |
| `failed` | `failed.step`/`failed.index` stopped execution; `unattempted` lists later steps. Inspect `failed.reason` and `outcomeUnknown`. |
| `invalid_plan` | Invalid instruction, unknown name, malformed/excessive model output; nothing ran. Invalid args discovered **at execution** instead yield `failed` / `invalid_args`, possibly after earlier steps. |
| `planner_error`, `context_error`, `stale_planning`, `cancelled` | Planning failed, context was invalid/changed during planning, or planning was aborted. No steps ran. Abort after some steps yields `failed` / `cancelled` with progress. |

`failed.reason` is `invalid_args`, `unavailable`, `denied`, `stale`, `cancelled`, `execution_error` or `check_error`. Errors in checks become `check_error` without exposing their message. Only `execution_error` sets `outcomeUnknown: true`: an external operation may have succeeded before throwing. There is **no rollback**, atomic transaction or guaranteed retry/idempotency. An `AbortSignal` is cooperative and cannot interrupt a running `execute`.

Current bounds: at most 64 capabilities, 32 KiB of combined public guidance, 16 steps per proposal, 4 KiB instruction, 64 KiB JSON-safe data and nesting depth 32. These are built-in limits, not configuration knobs. Model quality and backend security are outside the core's guarantees.
