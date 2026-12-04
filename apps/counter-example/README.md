[English](README.md) · [Русский](README.ru.md)

# Counter example

The smallest runnable integration of `@capability-runtime/core`. A plain TypeScript counter has two launch modes: a real local model or a deterministic offline planner. No Vue or application server.

**Real model:** start an OpenAI-compatible server with `qwen3.8-flash-next-q2_0` at `http://127.0.0.1:8080/v1`, then from the repository root run:

```sh
corepack pnpm install
corepack pnpm counter:model
```

`COUNTER_REQUEST` in [`src/index.ts`](src/index.ts) contains the text sent to the model. Change that constant to try a different instruction; `MODEL_ENDPOINT` and `MODEL_NAME` configure where the request goes. The result is model-dependent; see the [request walkthrough](../../docs/guide.md).

**Offline check:** no model required:

```sh
corepack pnpm --filter @capability-runtime/counter-example start
```

Expected offline output: `{"status":"completed","count":2}`. Run its tests with `corepack pnpm --filter @capability-runtime/counter-example test`. The full [developer guide](../../docs/guide.md) covers the request flow, public API, confirmation, and Vue.
