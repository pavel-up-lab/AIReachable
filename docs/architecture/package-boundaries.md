# Architecture: library modules and playground FSD

[English](package-boundaries.md) · [Русский](package-boundaries.ru.md)

Feature-Sliced Design [describes application structure](https://feature-sliced.github.io/documentation/docs/get-started/overview), not the internals of a reusable library. This repository deliberately applies FSD to the Vue playground; the library packages use internal modules and **one package entrypoint each** instead of application layers. The initial `0.1.0` packages are published; core and Vue `0.2.0` are release candidates. No package imports from `apps/` or `examples/`.

| Location | Role | Public surface |
| --- | --- | --- |
| `packages/core/src/types` | `Planner`, `Capability`, `RuntimeStatus` contracts | Re-exported by `@aireachable/core` |
| `packages/core/src/registry` | Registered capabilities and bounded public model guidance | Internal |
| `packages/core/src/validation` | Safe JSON data and proposal validation | Internal |
| `packages/core/src/runtime` | Planning, fresh-state checks, confirmation, execution | `CapabilityRuntime` re-exported by package root |
| `packages/provider-openai-compatible/src/config` | Transport types and endpoint validation | Provider types re-exported by package root |
| `packages/provider-openai-compatible/src/transport` | Chat request, bounded HTTP response and parsing | `createOpenAICompatibleProvider` re-exported by package root |
| `packages/vue/src/composable` | Optional Vue composable and lifecycle | Re-exported by `@aireachable/vue` |

`Planner` is the injection contract: an application may supply any object implementing `propose(request): Promise<unknown>`. The OpenAI-compatible provider is **one optional implementation**, configured with a `baseUrl`, `model`, optional `timeoutMs` and optional app-owned `fetch`. The core contains no hardcoded model endpoint, model name or framework. Credentials and production proxy are the responsibility of the integrating application. The library neither starts an LLM server nor creates its own backend.

Playground FSD dependency direction: `app → pages → features → entities → shared`. `app/config/model.ts` reads app-owned public model routing metadata; `app/providers/integration.ts` creates the planner and accepts registered capabilities. `app/App.vue` assembles these options with `features/project-actions` and passes them to `pages/project-desk`. The page renders the screen and uses `features/assistant` for Vue controls. `entities/project` owns local project data; `shared/lib` holds domain-free validation helpers. Feature/entity slices export through `index.ts` public APIs. Features do not import siblings or the app layer: app composition connects them. This is an application composition, **not** a package feature.

The local Vite proxy target (`MODEL_PROXY_TARGET`) exists only in dev-server configuration; `VITE_MODEL_BASE_URL`, `VITE_MODEL_NAME`, and `VITE_MODEL_TIMEOUT_MS` are public client build settings. Do not place API keys in `VITE_*`. The default model and endpoint belong to example apps only, not the library. See [the developer guide](../guide.md) for runtime semantics.
