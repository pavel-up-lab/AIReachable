# Project desk playground

[English](README.md) · [Русский](README.ru.md)

Fictional Vue 3 + Vite + TypeScript project list and details screens, wired to the workspace capability runtime and OpenAI-compatible provider. **This directory is the test application, not the library.** Its [FSD structure](../../docs/architecture/package-boundaries.md) keeps `app/config/model.ts` (model routing), `app/providers/integration.ts` (provider/capability composition), `features/project-actions` (host actions), `entities/project` (fictional data and mock API), and `pages/project-desk` (UI) separate. Reusable implementation stays in [`packages/`](../../packages/), while smaller integrations live in [`examples/`](../../examples/). Project data lives locally. After confirmation, the app makes a real HTTP POST to the public [JSONPlaceholder](https://jsonplaceholder.typicode.com/guide/) mock API; **the response is simulated and nothing is persisted**. Reset sample clears local state only.

## Start

1. Run an OpenAI-compatible chat-completions server on **127.0.0.1:8080** serving model `qwen3.8-flash-next-q2_0` at `POST /v1/chat/completions`. No API key is sent.
2. From the repository root run `corepack pnpm install`, then `corepack pnpm playground`. Open the URL printed by Vite (bound to 127.0.0.1).
3. Use the sample prompt to navigate, edit and add a task. The submit step pauses: inspect its effect and arguments, then click **Send to mock API** or **Reject**.

Copy [`.env.example`](.env.example) to `.env` to override **app-owned** `VITE_MODEL_BASE_URL`, `VITE_MODEL_NAME`, `VITE_MODEL_TIMEOUT_MS`, or development-only `MODEL_PROXY_TARGET`. Defaults work with the local model on `127.0.0.1:8080`. `VITE_*` values are public; **never put API keys there**. The Vite **development-only** proxy rewrites `/api/llm/v1/...` to `/v1/...` on the configured target. If you change `VITE_MODEL_BASE_URL` away from `/api/llm/v1`, configure routing for that path yourself. The application's submit function calls JSONPlaceholder directly, without a proxy or credentials. **Never enter real data:** the mock service is public. There is no production proxy, production authentication, or real project backend. Do not expose this playground as a production service. Running `corepack pnpm build`, `corepack pnpm typecheck` and `corepack pnpm test` from the root checks the workspace.

All four capabilities are registered globally on both screens. Local navigation and edits run without confirmation; submit calls a host-owned HTTP adapter only after user confirmation (backend effects require confirmation by default). Arguments are strictly validated at runtime and local edits mutate Vue reactive state; there is no DOM automation. A model may return an invalid plan, either endpoint may be unavailable, or a request may fail with an uncertain outcome. The UI reports these without claiming persistence. State is lost on reload.

The [first scenario](../../docs/architecture/first-scenario.md) is a target/testable design, not a claim that this playground generates a generic diff or performs real backend persistence.
