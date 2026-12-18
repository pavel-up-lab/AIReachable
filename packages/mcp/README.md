[English](README.md) · [Русский](README.ru.md)

# @aireachable/mcp

All tool calls enter the same Core validation, principal, policy, precondition
and confirmation path as model plans. Public failures include Core's stable
redacted `error` metadata. A pending tool call is returned as
`INTERACTION_REQUIRED`; MCP cannot approve it. Keep each authenticated user's
runtime/session isolated and perform authoritative authorization in the
application backend.

**Register once. Connect any compatible AI.** A Node.js MCP server adapter for
AIReachable Core capabilities. This package does not connect to browser sessions:
a WebMCP-to-Node bridge is separate future work.

The official TypeScript MCP SDK exposes each registered capability as a Tool,
with its existing name, description and JSON object `parameters` schema.
`defineCapability({ args })` generates that schema automatically. Capabilities
without `parameters` receive a permissive object schema; Core still runs their
custom `schema.parse`. A non-object `parameters` schema is rejected at startup.
No action is implemented twice: each Tool calls `CapabilityRuntime.submit()` with
one proposed step. Core checks arguments, availability, authorization, fresh
context, confirmation and execution. MCP responses contain only status and
counts, never context, arguments, or return values. An execution error can
return `outcomeUnknown: true`: **inspect the host before retrying**.

## Install

Node.js 22+:

```sh
npm install @aireachable/core @aireachable/mcp
```

In this repository, build with `corepack pnpm build`. The runnable example is
[examples/mcp-node](../../examples/mcp-node/README.md).

## stdio (local client)

```ts
import { connectStdio } from '@aireachable/mcp'
import { defineCapability } from '@aireachable/core'

const note = defineCapability({
  name: 'note.open',
  description: 'Open note by id',
  args: { id: { type: 'string' } },
  effect: 'local',
  confirmation: 'none', // Opt in deliberately; otherwise Core pauses for approval.
  available: ({ id }) => id === 'n1',
  execute: ({ id }) => openNote(id),
})

await connectStdio({
  capabilities: [note],
  getContext: () => ({ activeNoteId: 'n1' }),
  planner: { propose: async () => ({ steps: [] }) },
})
```

Point an MCP client's stdio server configuration at the built Node entrypoint:

```json
{
  "mcpServers": {
    "notes": {
      "command": "node",
      "args": ["/absolute/path/to/your/server.js"]
    }
  }
}
```

Use stderr for application logs; stdout is reserved for MCP. One stdio process
has one runtime. To approve a pending action, the trusted host must keep the
`McpRuntime` returned by `connectStdio()`, inspect `pending()` and call
`confirm()` or `reject()` in its own UI. MCP clients cannot approve a pending
action.

## Streamable HTTP (remote client)

Mount `createHttpMcpHandler(config).handle` on your Node HTTP server:

```ts
import { createServer } from 'node:http'
import { createHttpMcpHandler } from '@aireachable/mcp'

const handler = createHttpMcpHandler({
  allowedHosts: ['127.0.0.1:3000'],
  authenticate: async (request) => {
    const user = await verifyBearerToken(request.headers.authorization)
    return user ? { subject: user.id } : null
  },
  createOptions: (identity) => ({
    capabilities: capabilitiesFor(identity.subject),
    getContext: () => contextFor(identity.subject),
    planner: { propose: async () => ({ steps: [] }) },
  }),
  onSession: (id, instance, identity) => {
    // Keep an application-only reference for a trusted approval UI.
    rememberSession(id, instance, identity)
  },
})

createServer((request, response) => {
  void handler.handle(request, response)
}).listen(3000, '127.0.0.1')
```

Replace `verifyBearerToken`, `capabilitiesFor`, `contextFor` and
`rememberSession` with your own host code. `authenticate` must verify
credentials **on every request**; sessions are bound to `identity.subject`.
Use an exact `Host` allowlist (including the port). Origins are rejected
unless explicitly listed in `allowedOrigins`; native clients may omit `Origin`.
Terminate TLS upstream for remote deployments and protect your token store.
The host must enforce access control in its backend too.

Each HTTP session has its own Core runtime, identity-bound capabilities and
context; the session ID alone grants no access. By default at most 100 sessions
are accepted. Call `sweep()` periodically to close idle sessions (default 30
minutes) and `close()` on shutdown. Sessions with pending confirmations are
**not** evicted and clients cannot DELETE them while pending; the host must
explicitly resolve or reject them. Define an application policy for unresolved
sessions, memory, and revocation. `onSession` is host-only, never an MCP tool.

To connect an official TypeScript SDK client:

```ts
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const client = new Client({ name: 'notes-client', version: '1.0.0' })
await client.connect(
  new StreamableHTTPClientTransport(new URL('http://127.0.0.1:3000/mcp'), {
    requestInit: { headers: { authorization: `Bearer ${process.env.MCP_TOKEN}` } },
  }),
)
console.log((await client.listTools()).tools.map(({ name }) => name))
await client.close()
```

`createMcpRuntime(options)` is available to embed the low-level MCP `Server`
in another transport, with the same host-only `pending/confirm/reject` boundary.
MCP calls do not use `planner.propose`; Core currently requires the planner
option in `RuntimeOptions` for compatibility.
