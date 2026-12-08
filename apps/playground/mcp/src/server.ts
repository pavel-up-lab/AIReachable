import { createServer } from 'node:http'
import { createInterface } from 'node:readline'
import { createHttpMcpHandler } from '@aireachable/mcp'
import type { McpRuntime } from '@aireachable/mcp'
import { createProjectOptions } from './projects.js'

const port = Number(process.env.PLAYGROUND_MCP_PORT ?? 3001)
const token = process.env.PLAYGROUND_MCP_TOKEN
if (!token || !Number.isSafeInteger(port) || port < 1 || port > 65535) {
  throw new Error('Set PLAYGROUND_MCP_TOKEN and a valid PLAYGROUND_MCP_PORT')
}

const sessions = new Map<string, McpRuntime>()
const handler = createHttpMcpHandler({
  allowedHosts: [`127.0.0.1:${port}`],
  authenticate: (request) =>
    request.headers.authorization === `Bearer ${token}` ? { subject: 'demo' } : null,
  createOptions: () => createProjectOptions(),
  onSession: (sessionId, instance) => {
    sessions.set(sessionId, instance)
    process.stderr.write(`MCP session ${sessionId} connected\n`)
  },
})
const server = createServer((request, response) => {
  void handler.handle(request, response)
})

server.listen(port, '127.0.0.1', () => {
  process.stderr.write(`Playground MCP server: http://127.0.0.1:${port}/mcp\n`)
})

// Host-only approval. The MCP client cannot invoke either command.
const commands = createInterface({ input: process.stdin })
commands.on('line', (line) => {
  const [action, sessionId] = line.trim().split(/\s+/)
  const instance = sessions.get(sessionId ?? '')
  const pending = instance?.pending()

  if (!instance || !pending || (action !== 'approve' && action !== 'reject')) {
    process.stderr.write('Expected approve <session-id> or reject <session-id>\n')
    return
  }

  process.stderr.write(`Review: ${JSON.stringify(pending.pending.step)}\n`)

  if (action === 'reject') {
    instance.reject()
    process.stderr.write('Rejected\n')
    return
  }

  void instance
    .confirm()
    .then((result) => {
      process.stderr.write(`Approval result: ${result.status}\n`)
    })
    .catch(() => {
      process.stderr.write('Could not confirm; check current session state\n')
    })
})

const sweep = setInterval(() => handler.sweep(), 60_000)
process.on('SIGINT', () => {
  clearInterval(sweep)
  commands.close()
  void handler.close().then(() => server.close())
})
