[English](README.md) · [Русский](README.ru.md)

# Counter example

The smallest runnable integration of `@capability-runtime/core`. It uses a deterministic planner and a plain TypeScript state object: no model, Vue, network, or server.

From the repository root:

```sh
corepack pnpm install
corepack pnpm --filter @capability-runtime/core build
corepack pnpm --filter @capability-runtime/counter-example start
```

Expected output: `{"status":"completed","count":2}`. Run its three tests with `corepack pnpm --filter @capability-runtime/counter-example test`. Read the full [developer guide](../../docs/guide.md) for a step-by-step explanation, the API reference, confirmation, model integration and Vue.
