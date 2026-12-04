# Project desk playground

[English](README.md) · [Русский](README.ru.md)

Fictional Vue 3 + Vite + TypeScript project list and details screens, wired to the workspace capability runtime and OpenAI-compatible provider. **All project data and submitted snapshots are LOCAL DEMO in-memory simulations, not remotely persisted.** Reset sample clears both.

## Start

1. Run an OpenAI-compatible chat-completions server on **127.0.0.1:8080** serving model `qwen3.8-flash-next-q2_0` at `POST /v1/chat/completions`. No API key is sent.
2. From the repository root run `corepack pnpm install`, then `corepack pnpm playground`. Open the URL printed by Vite (bound to 127.0.0.1).
3. Use the sample prompt to navigate, edit and add a task. The submit step pauses: inspect its effect and arguments, then click **Confirm local demo submit** or **Reject**.

The provider calls only relative `/api/llm/v1`; the Vite **development-only** proxy rewrites `/api/llm/v1/...` to `/v1/...` on `http://127.0.0.1:8080`. There is no production proxy, production authentication, or remote project backend. Do not expose this playground as a production service. Running `corepack pnpm build`, `corepack pnpm typecheck` and `corepack pnpm test` from the root checks the workspace.

All four capabilities are registered globally on both screens. Local navigation and edits run without confirmation; submit calls a host-owned in-memory adapter only after explicit user confirmation. Arguments are strictly validated at runtime and execution mutates Vue reactive state; there is no DOM automation. A model may return an invalid plan or the local endpoint may be unavailable; the UI reports that without pretending to have saved. State is lost on reload.

The [first scenario](../../docs/architecture/first-scenario.md) is a target/testable design, not a claim that this LOCAL DEMO generates a generic diff or performs real backend persistence.
