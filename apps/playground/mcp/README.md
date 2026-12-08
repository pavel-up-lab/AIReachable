# Project desk MCP server

Separate Node.js demonstration of the Project desk capabilities: the same
`project.navigate`, `project.search`, `project.filter`, `project.show_list`,
`project.create`, `project.edit`, `project.delete` and `project.add_task` Tool
names, Core validation and confirmation rules. **This server does not read or
modify the open browser tab.** Each authenticated MCP connection starts with
its own copy of synthetic projects, in memory only. Restarting or closing a
session discards its changes; it has no database, browser bridge or LLM.

From the repository root, build and start the server:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm build
PLAYGROUND_MCP_TOKEN=choose-a-local-token corepack pnpm --filter @aireachable/playground mcp
```

In another terminal, use the bundled external MCP client:

```sh
PLAYGROUND_MCP_TOKEN=choose-a-local-token corepack pnpm --filter @aireachable/playground mcp:client
```

The client lists Tools, opens Atlas and requests its deletion. Deletion returns
`pending`; it **does not execute** until the host reviews the request. The
server prints a session ID to stderr; type `approve <session-id>` or
`reject <session-id>` in the **server** terminal and then press Enter in the
client terminal. The approval commands are not MCP Tools. The optional
`PLAYGROUND_MCP_PORT` defaults to 3001.

To connect a compatible MCP client instead of the bundled one, configure a
Streamable HTTP endpoint `http://127.0.0.1:3001/mcp` and send
`Authorization: Bearer <PLAYGROUND_MCP_TOKEN>` on **every request**. The server
accepts loopback Host only. Its shared demo token and terminal confirmation
are for local demonstration, not production authentication or approval.
Clients cannot see project state from MCP tool results; operations return
status and counts. Use the [standalone example](../../../examples/mcp-node/README.md)
for a smaller setup, and the [MCP adapter reference](../../../packages/mcp/README.md)
for embedding in your own host.

## Browser-tab bridge (separate local process)

The bridge below controls **only the explicitly enabled browser tab**, rather
than the isolated Node.js demo state above. From the repository root, start
the playground and bridge in separate terminals:

```sh
corepack pnpm playground
corepack pnpm --filter @aireachable/playground mcp:bridge
```

Open the exact URL Vite prints (normally `http://127.0.0.1:5173`), click
**Enable MCP bridge** in the separate block above the workspace,
and copy its one-time pairing code. In a third terminal run:

```sh
corepack pnpm --filter @aireachable/playground mcp:bridge:client
```

Enter the code when prompted, or set `PLAYGROUND_PAIR_CODE` for this bundled
client. The sample lists tools, navigates to Atlas and requests deletion.
Deletion stays **pending** until you review the proposed step and approve or
reject it **in that browser tab**. Neither the MCP client nor Node bridge has
an approval tool. The bridge endpoint is
`http://127.0.0.1:3002/mcp` (override its port using
`PLAYGROUND_BRIDGE_PORT` in both bridge and client processes).

Other MCP clients must send `Authorization: Bearer <pairing-code>` on the
initialization request, then read `X-Playground-Session-Token` from its response
and send `Authorization: Bearer <session-token>` with its returned
`Mcp-Session-Id` on **every later request**. The pairing code is single-use,
expires after five minutes, and cannot authorize an active session. Connect
only over loopback: the WebSocket pairing endpoint accepts the exact
`http://127.0.0.1:5173` origin by default. If Vite picks another port because
5173 is occupied, restart the bridge with `PLAYGROUND_BRIDGE_ORIGIN` set to the
exact URL Vite printed (for example
`PLAYGROUND_BRIDGE_ORIGIN=http://127.0.0.1:5177 corepack pnpm --filter @aireachable/playground mcp:bridge`).
Do not open the playground as `localhost`: the bridge expects `127.0.0.1`.
HTTP rejects browser `Origin` headers and
unexpected `Host` values. Keep the token and code private; this is a local
demo, not a production remote-access service.

### Control this tab from OpenCode V2

The local stdio proxy at `apps/playground/mcp/dist/opencode.js` forwards the
browser's capability schemas and tool calls to the paired tab. The provided
[`opencode.jsonc`](../../../opencode.jsonc) configures it under the
`playground` MCP server **disabled by default**, so normal OpenCode sessions do
not consume or reuse a pairing code accidentally. Open OpenCode in this
worktree to use the project configuration.

1. Build the project with `corepack pnpm build`. Start the page and bridge as
   above, enable the tab, and copy its fresh one-time code.
2. From the repository root, store the code temporarily with owner-only
   permissions. Replace the placeholder without including `<` and `>`:

   ```sh
   PLAYGROUND_PAIR_CODE_FILE=/tmp/opencode/aireachable-playground-pair corepack pnpm --filter @aireachable/playground-mcp bridge:pair -- YOUR_ONE_TIME_CODE
   ```

3. In OpenCode opened in this worktree, remove `"disabled": true` from
   `opencode.jsonc` (or change it to `false`), then use `/mcps`
   to connect `playground`. Check that it reports connected before asking the
   agent to call `playground_project_navigate` or `playground_project_delete`.
   If Code Mode is active, the agent can discover the grouped tools under
   `tools.playground`. Approval of pending operations stays **on the page**.

The proxy reads and deletes the private code file on startup, swaps to a
per-session token inside its process, and never prints credentials on MCP
stdout. For a new session or after disconnection, enable the tab again and
repeat the pairing with a fresh code. Do not configure this as a remote server
with a static bearer token: the first request consumes that token.
