# Architecture: library modules and playground FSD

[English](package-boundaries.md) · [Русский](package-boundaries.ru.md)

Feature-Sliced Design [describes application structure](https://feature-sliced.github.io/documentation/docs/get-started/overview), not the internals of a reusable library. This repository deliberately applies FSD to the Vue playground; the library packages use internal modules and **one package entrypoint each** instead of application layers. Core and Vue `0.2.0` are published; provider `0.2.0` is prepared for publication. No package imports from `apps/` or `examples/`.

| Location | Role | Public surface |
| --- | --- | --- |
| `packages/core/src/types` | `Planner`, `Capability`, `RuntimeStatus` contracts | Re-exported by `@aireachable/core` |
| `packages/core/src/registry` | Registered capabilities and bounded public model guidance | Internal |
| `packages/core/src/validation` | Safe JSON data and proposal validation | Internal |
| `packages/core/src/runtime` | Planning, fresh-state checks, confirmation, execution | `CapabilityRuntime` re-exported by package root |
| `packages/provider-openai-compatible/src/config` | Transport types and endpoint validation | Provider types re-exported by package root |
| `packages/provider-openai-compatible/src/transport` | Chat request, bounded HTTP response and parsing | `createOpenAICompatibleProvider` re-exported by package root |
| `packages/vue/src/composable` | Optional Vue composable and lifecycle | Re-exported by `@aireachable/vue` |
| `packages/mcp/src/tools` | Node.js MCP Tools backed by one Core runtime per connection | `createMcpRuntime` and host-only approval handles |
| `packages/mcp/src/stdio`, `packages/mcp/src/http` | Local stdio and authenticated, isolated Streamable HTTP | `connectStdio`, `createHttpMcpHandler` |

`Planner` is the injection contract: an application may supply any object implementing `propose(request): Promise<unknown>`. The OpenAI-compatible provider is **one optional implementation**, configured with a `baseUrl`, `model`, optional `timeoutMs` and optional app-owned `fetch`. The core contains no hardcoded model endpoint, model name or framework. Credentials and production proxy are the responsibility of the integrating application. The library neither starts an LLM server nor creates its own backend.

Playground FSD dependency direction: `app → pages → features → entities → shared`. `app/config/model.ts` validates the model endpoint and name entered on the page; `app/providers/integration.ts` creates the planner and accepts registered capabilities. `app/App.vue` assembles these options with `features/project-actions` and passes them to `pages/project-desk`. The page renders the screen and uses `features/assistant` for Vue controls. `entities/project` owns local project data; `shared/lib` holds domain-free validation helpers. Feature/entity slices export through `index.ts` public APIs. Features do not import siblings or the app layer: app composition connects them. This is an application composition, **not** a package feature.

The playground has no hardcoded model endpoint or model name. A user enters an absolute HTTP(S) API prefix and a model name in the page. A loopback-only Vite dev proxy handles `http://127.0.0.1` endpoints without CORS in local development; other endpoints connect directly and need CORS. The proxy is not in the production build. Neither the app nor the library accepts model credentials here. See [the developer guide](../guide.md) for runtime semantics.
