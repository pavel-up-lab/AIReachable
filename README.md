[English](README.md) · [Русский](README.ru.md)

# AIReachable — capability runtime prototype

> **AIReachable is the selected working product name, not a cleared trademark, domain or npm namespace.**
> Package names remain `@capability-runtime/*` until a publishing namespace is verified.

An experimental TypeScript runtime for AI-proposed calls to functions explicitly registered by an application. It does **not** click UI elements or discover arbitrary application functions. The model proposes a sequence; the runtime validates each proposed action and its arguments, checks live availability, pauses for developer-declared confirmation, and invokes application-owned functions. Vue reflects changes made to its reactive state.

This is an early prototype, **not** a production-ready library or a general agent runtime. See [the architecture decision](docs/adr/0001-capability-runtime.md) and [the first scenario](docs/architecture/first-scenario.md).

## Try the local playground

Requirements: Node.js 22, Corepack, and an OpenAI-compatible server at `http://127.0.0.1:8080/v1` serving model `qwen3.8-flash-next-q2_0`.

```sh
corepack pnpm install
corepack pnpm playground
```

Open `http://127.0.0.1:5173/`. Try: “Open Atlas launch, change its status to Done, add a task named Publish release notes, then submit it.”

Vite proxies same-origin `/api/llm/v1/...` requests to the local LLM server **only in development**. No API key is embedded. The project list and the confirmed “submit” result are **synthetic in-memory demo data, not a remote project backend**. Run `corepack pnpm build`, `corepack pnpm typecheck`, and `corepack pnpm test` to check the workspace.

## Current boundaries

- `packages/core`: framework-independent capability registry, validation, execution, confirmation gate and structured progress/failure results.
- `packages/provider-openai-compatible`: real HTTP planner for a compatible Chat Completions endpoint. Its JSON output is untrusted; core validates it before invoking any function.
- `packages/vue`: [headless Vue composable](packages/vue/README.md) exposing reactive plan status, confirmation controls and cleanup. Application-owned functions still update Vue state.
- `apps/playground`: Vue application with two screens and four registered capabilities. Navigation and local edits run immediately by explicit developer opt-out; simulated submit pauses for confirmation.

Unknown effects require confirmation by default. An application must accurately declare which functions have backend or autosave effects; the runtime cannot infer side effects from a function name. Backend authorization and validation remain the application's responsibility. Multi-step plans can partially complete; there is no automatic rollback or universal preview of arbitrary function effects.

**Not yet included:** a production backend connector, persistence, retry/idempotency guarantees, and publishing-ready package names. Never expose the development proxy as a public production endpoint.
