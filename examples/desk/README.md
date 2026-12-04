[English](README.md) · [Русский](README.ru.md)

# Framework-free desk example

A second, independent host for `@aireachable/core`: no Vue, LLM, browser, API keys, or network. Its deterministic planner stands in for any `Planner`. The host registers `note.open` and `note.archive`, owns the note state, and treats archive as a backend-classified effect that needs confirmation by default. In this example `archivedIds` is **local test data, not a real backend**.

The third action, `note.setChecklist`, demonstrates nested `args`: a required
`note.id` and an `items` array of objects with required `title` fields (1–5
items). One declaration supplies planner guidance, argument validation and
TypeScript callback types. A malformed item cannot update the checklist;
earlier actions in the plan remain applied.

For progress UI, `summarizePlan(result)` returns completed action names, the
current pending/failed/rejected action and actions not yet started. It omits
model-supplied arguments; the app chooses its own user-facing labels. A failed
external action with `outcomeUnknown: true` must not be presented as rolled back.

[`src/index.ts`](src/index.ts) describes strict argument fields inline
for both actions with `defineCapability({ args: { ... } })`
and assembles them with `createCapabilityBuilder`; the backend-classified action
still pauses for confirmation and rechecks `authorize` afterwards.

Run from the repository root:

```sh
corepack pnpm install
corepack pnpm build
corepack pnpm --filter @aireachable/example-desk test
```

See [`src/index.ts`](src/index.ts) for the public API integration and [`test/desk.test.mjs`](test/desk.test.mjs) for full request → pending → confirm/reject flows and checklist validation. Revoking permission while pending produces `failed` with reason `denied`; an actual backend must independently authorize writes. This example is private; the nested-`args` API is not yet published in `@aireachable/core`.
