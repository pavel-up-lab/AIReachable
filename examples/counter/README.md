[English](README.md) · [Русский](README.ru.md)

# Counter example

The smallest runnable integration of `@aireachable/core`. A plain TypeScript counter has two launch modes: a real local model or a deterministic offline planner. No Vue or application server.

[`src/index.ts`](src/index.ts) puts a strict integer field directly in
`defineCapability({ args: { ... } })` for validation and planner guidance, plus
`createCapabilityBuilder` helpers. They preserve the usual `CapabilityRuntime`
validation; `schema.parse` still checks model arguments, and this local action
explicitly opts out of confirmation.

**Real model:** start an OpenAI-compatible server with `qwen3.8-flash-next-q2_0` at `http://127.0.0.1:8080/v1`, then from the repository root run:

```sh
corepack pnpm install
corepack pnpm counter:model
```

`COUNTER_REQUEST` in [`src/index.ts`](src/index.ts) contains the text sent to the model. Change that constant to try a different instruction; `MODEL_ENDPOINT` and `MODEL_NAME` configure where the request goes. The result is model-dependent; see the [request walkthrough](../../docs/guide.md).

**Offline check:** no model required:

```sh
corepack pnpm --filter @aireachable/example-counter start
```

Expected offline output: `{"status":"completed","count":2}`. Run its tests with `corepack pnpm --filter @aireachable/example-counter test`. The full [developer guide](../../docs/guide.md) covers the request flow, public API, confirmation, and Vue.
