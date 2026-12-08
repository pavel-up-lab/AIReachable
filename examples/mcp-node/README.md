# Node.js MCP external-client example

Synthetic notes and no external network, database or LLM. Build the workspace:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm build
```

## Local stdio client

Configure a compatible MCP client with:

```json
{
  "mcpServers": {
    "aireachable-notes": {
      "command": "node",
      "args": ["/absolute/path/to/AIReachable/examples/mcp-node/dist/stdio.js"]
    }
  }
}
```

`note.read` executes immediately (host opted out of confirmation), while
`note.archive` remains pending until the host confirms. For an automated
external-client handshake, run:

```sh
corepack pnpm --filter @aireachable/example-mcp-node test
```

## Streamable HTTP client

In one terminal:

```sh
MCP_TOKEN=local-demo-token corepack pnpm --filter @aireachable/example-mcp-node start:http
```

In another:

```sh
MCP_TOKEN=local-demo-token corepack pnpm --filter @aireachable/example-mcp-node connect:http
```

The client uses the official TypeScript SDK, lists Tools, invokes `note.read`
and requests `note.archive`. It waits while approval is pending. The host
operator types `approve <session-id>` or `reject <session-id>` into the server
terminal after reviewing the pending arguments, then presses Enter in the
client terminal. Do not copy this demo's in-memory token
comparison or terminal approval into a production service: use real
authentication, an authenticated host-only approval UI, TLS, a revocation
policy and backend access checks. This server binds only to `127.0.0.1`.
