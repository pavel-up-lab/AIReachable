[English](README.md) · [Русский](README.ru.md)

# Framework-free desk example

A second, independent host for `@capability-runtime/core`: no Vue, LLM, browser, API keys, or network. Its deterministic planner stands in for any `Planner`. The host registers `note.open` and `note.archive`, owns the note state, and treats archive as a backend-classified effect that needs confirmation by default. In this example `archivedIds` is **local test data, not a real backend**.

Run from the repository root:

```sh
corepack pnpm install
corepack pnpm build
corepack pnpm --filter @capability-runtime/example-desk test
```

See [`src/index.ts`](src/index.ts) for the public API integration and [`test/desk.test.mjs`](test/desk.test.mjs) for full request → pending → confirm/reject flows. Revoking permission while pending produces `failed` with reason `denied`; an actual backend must independently authorize writes. No packages are published.
