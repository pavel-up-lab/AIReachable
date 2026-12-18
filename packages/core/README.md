[English](README.md) · [Русский](README.ru.md)

# @aireachable/core

Framework-independent AIReachable runtime. Your application registers functions and supplies a `Planner`; the core validates the proposed JSON plan and calls only those functions. No model transport, DOM handling, router or backend is included.

## Public exports

From `@aireachable/core`: `CapabilityRuntime`; optional helpers `defineCapability`, `defineArguments`, `createCapabilityBuilder`, `isPending`, `isFailure`, `progress`, `summarizePlan`, `errorFromStatus`, `resolveEntity`, `exportInputSchema`, `exportOutputSchema`; and the runtime, schema, policy, principal, context and error types exported by the package entrypoint. Internal subpaths are **not** public exports.

The P0 contracts and requirement matrix are documented in
[`docs/p0-runtime.md`](../../docs/p0-runtime.md). The short rule is **AI
proposes. Runtime validates. Application executes.**

### Schema-first and policy-first capabilities

`schema` and `resultSchema` accept either the existing synchronous
`{ parse(input) }` contract or Standard Schema V1 (sync or async).
Standard-JSON-Schema-capable validators automatically provide draft 2020-12
planner/transport guidance. Core has no runtime dependency on a validator.

Use `read`, `reversible-write`, `irreversible-write` or `external-action` for
new capabilities. Set `policy.permissions`, `policy.confirmation` and
`policy.userInteraction`; supply the trusted identity with `getPrincipal`.
Model arguments are never a principal. Supply `getContextEnvelope` with a
revision and optional expiry for freshness checks, and use `precondition` for a
side-effect-free host check.

Pending results now include a safe `preview`, one-use `previewToken` and
`expiresAt`. `confirm()` remains compatible and means trusted UI approval.
Trusted integrations can call
`commit(token, 'ui' | 'programmatic' | 'external')`; a capability with required
user interaction cannot be programmatically approved. Permissions, context and
preconditions are checked again immediately before `execute`.
`prepare(proposal, signal?, expectedContext?)` is the explicit protocol name
for `submit(...)`; both use the same path and grant no approval authority.

When `resultSchema` is present, a valid result appears on
`CompletedStep.result`. An invalid result produces `INVALID_RESULT` with an
unknown outcome: validation happens after the handler, so it does not imply
that a side effect did not occur. `errorFromStatus` provides stable redacted
metadata for host and adapter responses.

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

### Optional shorter authoring

The object contract above remains available. For simple arguments, put
`args` directly into `defineCapability`; the callback types are inferred:

```ts
import { createCapabilityBuilder, defineCapability } from '@aireachable/core'

const conciseAdd = defineCapability({
  name: 'counter.add',
  description: 'Add a positive integer to the counter',
  args: { amount: { type: 'integer', minimum: 1 } },
  effect: 'local',
  execute: ({ amount }) => { count += amount },
  confirmation: 'none',
  available: ({ amount }) => Number.isSafeInteger(count + amount),
})

const runtime = createCapabilityBuilder(planner)
  .add(conciseAdd)
  .build(() => ({ count }))

await runtime.request('Add two')
```

Inline `args` generates strict runtime validation and matching planner
parameters from a single shape: required strings, booleans, safe integers,
nested objects and homogeneous arrays. Optional bounds: `minLength`,
`minimum`/`maximum`, `minItems`/`maxItems`. Extra keys and coercion are
rejected at every depth. The generated guidance is an immutable snapshot:
changing the original shape after definition cannot change validation, and
the returned `parameters` cannot be edited to diverge from it:

```ts
const updateNote = defineCapability({
  name: 'note.update',
  description: 'Update the note',
  args: {
    note: { type: 'object', properties: {
      id: { type: 'string', minLength: 1 },
      tags: { type: 'array', items: { type: 'string' }, maxItems: 5 },
    } },
  },
  effect: 'backend', // Confirmation remains required by default.
  execute: saveNote,  // saveNote({ note }: { note: { id: string; tags: string[] } })
})
```

For reusable shapes use `defineArguments(shape)` with the positional form;
for unsupported constraints or types, use a handwritten `schema` and explicit
`parameters` instead. The old object form
`defineCapability({ name, description, schema, effect, execute, ... })` and
the positional form remain supported. `defineCapability` infers callback
arguments from `args` or `schema.parse` in TypeScript;
`createCapabilityBuilder` collects functions and calls the usual
`CapabilityRuntime` constructor on `build`. The helpers do **not** infer
permissions, disable confirmation or call the model.
For backend effects, omit `confirmation: 'none'` to keep the default gate.

`isPending(result)` and `isFailure(result)` narrow result variants in TypeScript;
`progress(result)` returns `{ completed, unattempted }` for partial-result UIs.
`summarizePlan(result)` groups completed action names, the current step
(`pending`, `failed` with its reason and `outcomeUnknown`, or `rejected`), and
not-yet-started action names. It omits model arguments; the app supplies
user-facing labels and handles uncertain external outcomes explicitly.
For metadata-only diagnostics, pass `onEvent(event)` to `CapabilityRuntime`
or as the second argument to builder `.build(getContext, { onEvent })`.
Events include stages, capability names, step indexes and result counts, **not**
instructions, arguments, context, exceptions or credentials. Listener errors
are ignored so diagnostics cannot interrupt execution.

Invalid declarations fail at registration with the offending field, for
example `args.note.properties.tags.maxItems`, `schema.parse` or a duplicate
capability name. Optional properties, unions, transforms and mixed-type arrays
are not supported in inline `args`: use a custom `schema.parse` and
`parameters` for those cases. Responses from the untrusted model still yield
generic `invalid_plan`/`invalid_args` statuses without exposing raw input.

The planner above is deterministic; supply any object satisfying `Planner` for a model. `getContext()` must return fresh, plain JSON-safe data, not a Vue proxy or secrets. Registration is global to the runtime instance; an unavailable action can still appear in the model's catalog.

## Contracts

| API | Behavior |
| --- | --- |
| `new CapabilityRuntime({ planner, capabilities, getContext })` | Validates capability names, uniqueness, effects and public guidance. A runtime can hold one pending plan. |
| `request(instruction, signal?)` or `request(instruction, { includeDescription: true }, signal?)` | Takes a context snapshot, awaits the planner, rejects a stale context, then runs steps until completion, confirmation or failure. The optional flag asks the planner for a description of this plan; omitted or `false` does not request one. Returns `Promise<RuntimeStatus>`. A concurrent request or unresolved pending plan **throws**. |
| `confirm(signal?)` | Resumes the pending step. Rechecks context, arguments, `available` and `authorize`; may return another `pending`. Without a pending plan (or while busy) **throws**. |
| `reject()` | Ends the pending plan with `rejected` and reports completed/remaining steps. Without a pending plan (or while busy) **throws**. |
| `Planner.propose({ instruction, capabilities, context, includeDescription?, signal? })` | Returns `Promise<unknown>`: untrusted `{ steps: [{ capability: 'name', args: { /* ... */ } }], description?: '...' }` or `{ steps: [] }`. The per-request `includeDescription` flag asks for an explanation; the planner receives only public name/description/optional parameters plus context, not executable callbacks. |

`Capability<T>` fields:

| Field | Contract |
| --- | --- |
| `name` | Unique identifier, 1–128 characters; Latin letter first, then letters/digits/`.`/`_`/`-`. Path segments `__proto__`, `prototype`, `constructor` are rejected. |
| `description` | Nonempty, natural-language planner guidance. Describe purpose and consequences. Do not include secrets. |
| `parameters?` | Explicit JSON-safe planner/transport hint. Legacy parsers must keep it consistent manually. Standard Schema inputs derive it from Standard JSON Schema; without a converter, provide it explicitly. |
| `schema` | Legacy `parse(input)` or Standard Schema V1 validator. Must reject invalid arguments and return JSON-safe data with the **same JSON representation** as the proposed args; coercion, inserting defaults and changing fields fail. Called again on confirmation. |
| `resultSchema?` | Validates and safely copies the handler result. Invalid output is not exposed and reports `INVALID_RESULT` with unknown outcome. |
| `available?(args)` | Live precondition; only `true` permits execution. Receives a detached copy. |
| `authorize?(args)` | Live host permission check; only `true` permits execution. Receives a detached copy; rechecked after confirmation. The backend must enforce permissions independently. |
| `execute(args)` | Host function; may be async. A result is exposed only when `resultSchema` validates it. Errors stop the plan and the outcome of an external effect may be unknown. |
| `effect` | Use `read`, `reversible-write`, `irreversible-write` or `external-action`. Legacy `local`, `backend` and `unknown` remain accepted. |
| `risk`, `policy` | Optional declarative risk, permission scopes, confirmation and user-interaction requirements. Critical/user-interactive actions cannot disable confirmation. |
| `precondition`, `preview` | Side-effect-free host callbacks. Preconditions run before prepare and commit; preview creates structured confirmation data. |
| `confirmation?` | `'required'` or `'none'`; **omitting it requires confirmation for every action**, even local ones. For backend writes/autosave do not opt out unless explicitly intended. |

`getContext()` is called again while planning, between steps and after confirmation. It must return plain JSON-safe data; no functions, dates, classes, accessors, cycles, reactive proxies or sensitive data. It is not a permission source. Context equality uses serialized snapshots: a state change restored to the same snapshot is not detectable. Model proposals are validated **step by step**, not re-planned after each execution.

An optional top-level `description` explains the plan in plain text (nonempty, at most 2048 UTF-8 bytes). The core rejects other extra fields and invalid descriptions. Valid descriptions appear on `pending`, `completed`, `failed`, `rejected` and `no_changes` results; without one, these results retain their previous shape. Descriptions are untrusted model text for display only: show the actual pending step and its arguments before approval, and never treat the text as authorization or proof of execution. Diagnostic events and `summarizePlan()` do not include it.

To request an explanation with the OpenAI-compatible provider, call `runtime.request('Save the project', { includeDescription: true })`. This preference is passed to the planner for that request only; it is not included in the model's user-data JSON. The core accepts a valid description even from a planner that returns one without being asked. Asking does not guarantee that the model will supply one.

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

Current bounds: at most 64 capabilities, 32 KiB of combined public guidance, 16 steps per proposal, 4 KiB instruction, 2048 bytes for an optional plan description, 64 KiB JSON-safe data and nesting depth 32. These are built-in limits, not configuration knobs. Model quality and backend security are outside the core's guarantees.
