# AIReachable Project desk demo

[English](README.md) · [Русский](README.ru.md)

The Vue 3 + Vite app is a bilingual, interactive **front-end project workspace**: a searchable/filterable table, a complete create/edit form, project details, a delete confirmation, and an assistant panel. The records are synthetic and live only in reactive browser memory; reload restores the samples. No project backend, database, persistence or third-party mock API is used.

The UI is available in **English and Russian**. Use the EN/RU selector in the header; the initial language follows your browser. The stored project statuses and assistant capability names stay stable when you switch languages.

The optional assistant proposes only registered application functions: navigate, search and filter the table, return from project details to the list, create, edit, delete and add task. Create/edit/delete pause for explicit confirmation; navigation, table controls and task addition are local opt-outs. Both the form and the assistant use the same host-owned project operations and shared table state. This is a demo application, not library code.

## Start

From the repository root, run `corepack pnpm install` and `corepack pnpm playground`. You can create, edit, search and delete records **without a model server**. To use the assistant, enter the **absolute HTTP(S) API base URL** and **model name** in the form above the workspace (e.g. `http://127.0.0.1:8080/v1` for a local OpenAI-compatible Chat Completions server). The provider appends `/chat/completions`; do not enter the full completions route. Nothing is sent to the endpoint until you submit a request to the assistant. The endpoint and model are kept in page memory only and are cleared on reload.

The **Plan format** selector defaults to Standard JSON. Compact indices is an opt-in provider format: model replies use `{"steps":[[index,{"field":"value"}]]}`; the provider expands them before the core processes the plan. Names and values of registered capabilities do not change. The option is available in provider `0.2.0`.

After **Plan & run**, the progress panel reports browser-measured time from the button handler to the resulting status. This includes model planning and automatic actions, but not setting up the model, entering the prompt, browser automation, or later human approvals. Check the completed steps and final table when comparing formats; repeated runs are needed to judge performance.

When using the local Vite dev server at `http://127.0.0.1`, an endpoint starting with `http://127.0.0.1` uses a **development-only, loopback-restricted proxy**: no CORS setup is needed on that model server. All other endpoints are called directly by the browser and must allow this page's origin via CORS; an HTTPS page generally cannot access a plain HTTP model endpoint due to mixed-content restrictions. The proxy is unavailable in production builds. There is no production backend, authentication, or support for API keys. Never enter credentials in the URL or submit real/private data: prompts and context leave the browser when you use the assistant. Switching or disconnecting the model clears the current plan; neither is allowed while a request or confirmation is in progress.

The [FSD structure](../../docs/architecture/package-boundaries.md) keeps `app/config/model.ts` (validation of page-entered model settings), `app/providers/integration.ts` (provider/capability composition), `features/project-actions` (host actions), `entities/project` (local data), and `pages/project-desk` (UI) separate. Run `corepack pnpm build`, `corepack pnpm typecheck` and `corepack pnpm test` from the root to check the workspace.

## Separate Node.js MCP server

The [Project desk MCP server](mcp/README.md) exposes the same kinds of project
actions to an external MCP client using **its own synthetic in-memory state per
connection**. It does not control this browser page. An optional, separate
[local browser bridge](mcp/README.md#browser-tab-bridge-separate-local-process)
controls only a tab you explicitly enable; approval stays in that tab.
See the MCP README for both runnable connections.

### Control the browser tab from OpenCode V2

The project includes a local stdio proxy configured in
[`opencode.jsonc`](../../opencode.jsonc), disabled until you explicitly pair a
tab. From the repository root, build once with `corepack pnpm build`, then run
the playground and bridge in separate terminals:

```sh
corepack pnpm playground
corepack pnpm --filter @aireachable/playground mcp:bridge
```

Open the exact `http://127.0.0.1:<port>` URL printed by Vite. In the **Browser
MCP bridge** block above the workspace, click **Enable MCP bridge** and copy
the one-time code. If Vite uses a port other than 5173, restart the bridge
with `PLAYGROUND_BRIDGE_ORIGIN` set to that exact URL, for example:

```sh
PLAYGROUND_BRIDGE_ORIGIN=http://127.0.0.1:5177 corepack pnpm --filter @aireachable/playground mcp:bridge
```

From the repository root, replace `YOUR_ONE_TIME_CODE` with the code shown in
the tab (without angle brackets):

```sh
PLAYGROUND_PAIR_CODE_FILE=/tmp/opencode/aireachable-playground-pair corepack pnpm --filter @aireachable/playground-mcp bridge:pair -- YOUR_ONE_TIME_CODE
```

Change `"disabled": true` to `false` in `opencode.jsonc`, then connect
`playground` using `/mcps` in OpenCode. Once connected, ask the agent to call
`playground_project_navigate` or another project tool. **Approve or reject
pending operations on the browser page**, not in OpenCode. For another session,
re-enable the tab and pair using a new code. The proxy consumes the private
temporary file on startup; do not put the code or session token in configuration.
See the [bridge instructions](mcp/README.md#control-this-tab-from-opencode-v2)
for details.
