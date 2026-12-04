# AIReachable landing & Project desk demo

[English](README.md) · [Русский](README.ru.md)

The Vue 3 + Vite app is a bilingual presentation landing page for AIReachable, with an embedded, fully interactive **front-end project workspace**: a searchable/filterable table, a complete create/edit form, project details, and a delete confirmation. The records are synthetic and live only in reactive browser memory; reload restores the samples. No project backend, database, persistence or third-party mock API is used.

The UI is available in **English and Russian**. Use the EN/RU selector in the header; the initial language follows your browser. The stored project statuses and assistant capability names stay stable when you switch languages.

The optional assistant proposes only registered application functions: navigate, search and filter the table, return from project details to the list, create, edit, delete and add task. Create/edit/delete pause for explicit confirmation; navigation, table controls and task addition are local opt-outs. Both the form and the assistant use the same host-owned project operations and shared table state. This is a demo application, not library code.

## Start

From the repository root, run `corepack pnpm install` and `corepack pnpm playground`. You can create, edit, search and delete records **without a model server**. To use the assistant, run an OpenAI-compatible chat-completions server on `127.0.0.1:8080` with model `qwen3.8-flash-next-q2_0` at `POST /v1/chat/completions`.

Use [`.env.example`](.env.example) to configure app-owned `VITE_MODEL_BASE_URL`, `VITE_MODEL_NAME`, `VITE_MODEL_TIMEOUT_MS`, or development-only `MODEL_PROXY_TARGET`. The Vite proxy forwards assistant requests to the configured model; prompts and context leave the browser when you use it. Never enter real data or put secrets in `VITE_*` variables. There is no production model proxy or authentication.

The [FSD structure](../../docs/architecture/package-boundaries.md) keeps `app/config/model.ts` (model routing), `app/providers/integration.ts` (provider/capability composition), `features/project-actions` (host actions), `entities/project` (local data), and `pages/project-desk` (UI) separate. Run `corepack pnpm build`, `corepack pnpm typecheck` and `corepack pnpm test` from the root to check the workspace.
