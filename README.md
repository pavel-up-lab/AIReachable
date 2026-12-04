[English](README.md) · [Русский](README.ru.md)

# AIReachable — capability runtime prototype

> **AIReachable is the selected working product name, not a cleared trademark, domain or npm namespace.**
> Package names remain `@capability-runtime/*` until a publishing namespace is verified.

An experimental TypeScript runtime for AI-proposed calls to functions explicitly registered by an application. It does **not** click UI elements or discover arbitrary application functions. The model proposes a sequence; the runtime validates each proposed action and its arguments, checks live availability, pauses for developer-declared confirmation, and invokes application-owned functions. Vue reflects changes made to its reactive state.

This is an early prototype, **not** a production-ready library or a general agent runtime. See [the architecture decision](docs/adr/0001-capability-runtime.md) and [the first scenario](docs/architecture/first-scenario.md).

**Start here:** [developer guide and counter example](docs/guide.md) — setup, complete public API, result statuses, model provider, and optional Vue integration.

## Try the local playground

Requirements: Node.js 22, Corepack, and an OpenAI-compatible server at `http://127.0.0.1:8080/v1` serving model `qwen3.8-flash-next-q2_0`.

```sh
corepack pnpm install
corepack pnpm playground
```

Open `http://127.0.0.1:5173/`. Try: “Open Atlas launch, change its status to Done, add a task named Publish release notes, then submit it to the mock API.”

Vite proxies same-origin `/api/llm/v1/...` requests to the local LLM server **only in development**. No API key is embedded. The project list is synthetic local data; after confirmation, the app sends it directly to the public [JSONPlaceholder](https://jsonplaceholder.typicode.com/guide/) mock API. Its response is fake and **does not persist anything**. Do not enter real data into the playground. Run `corepack pnpm build`, `corepack pnpm typecheck`, and `corepack pnpm test` to check the workspace.

## Repository map

| Location | Role | What belongs here |
| --- | --- | --- |
| `packages/` | **Library** | Importable core, model transport and optional framework adapters. No sample app state or application backend. |
| `examples/` | **Integration examples** | Small applications that **depend on** the library packages, declare their own capabilities, state and permissions. Not published. |
| `apps/` | **Test application** | A larger interactive Vue playground using the packages as workspace dependencies. Not published. |
| `docs/` | **Documentation** | [Developer guide](docs/guide.md) and architecture decisions. |

Dependency direction: **applications and examples → packages**, never the reverse. All `@capability-runtime/*` names are provisional workspace package identifiers, not published npm packages.
See [package boundaries and playground FSD](docs/architecture/package-boundaries.md): FSD organizes the application, while library packages have small internal modules and stable root exports.
For reproducible tarball/consumer checks and outstanding release gates, see the [release-candidate checklist](docs/release-checklist.md).

## Current boundaries

- `packages/core`: framework-independent capability registry, validation, execution, confirmation gate and structured progress/failure results.
- `packages/provider-openai-compatible`: real HTTP planner for a compatible Chat Completions endpoint. Its JSON output is untrusted; core validates it before invoking any function.
- `packages/vue`: [headless Vue composable](packages/vue/README.md) exposing reactive plan status, confirmation controls and cleanup. Application-owned functions still update Vue state.
- `apps/playground`: Vue application with two screens and four registered capabilities. Navigation and local edits run immediately by explicit developer opt-out; a real HTTP POST to a public mock API pauses for confirmation.
- `examples/counter`: [minimal counter integration](examples/counter/README.md) with both a real model and an offline mode.
- `examples/desk`: [framework-free host example](examples/desk/README.md) with a deterministic planner and tests of confirmation, rejection, and permission changes. It uses no LLM or network.

Unknown effects require confirmation by default. An application must accurately declare which functions have backend or autosave effects; the runtime cannot infer side effects from a function name. Backend authorization and validation remain the application's responsibility. Multi-step plans can partially complete; there is no automatic rollback or universal preview of arbitrary function effects.

Each registered capability may supply `available(args)` for live UI preconditions and `authorize(args)` for live, host-owned permission checks. Both are evaluated before every invocation, including after a confirmation pause. Returning `false` stops the plan with failure reason `unavailable` or `denied`; a thrown check stops it with `check_error`. These callbacks stay in the application and are never sent to the model. This does **not** replace authorization on the application's backend.

**Not yet included:** a production backend connector, persistence, retry/idempotency guarantees, and publishing-ready package names. Never expose the development proxy as a public production endpoint.
