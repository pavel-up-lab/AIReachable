import { createServer } from 'node:http'
import { createInterface } from 'node:readline'
import { createHttpMcpHandler } from '@aireachable/mcp'
import type { McpRuntime } from '@aireachable/mcp'
import { createNoteOptions } from './capabilities.js'

const port = Number(process.env.MCP_PORT ?? 3000)
const token = process.env.MCP_TOKEN
if (!token || !Number.isSafeInteger(port) || port < 1 || port > 65535) {
  throw new Error('Set MCP_TOKEN and a valid MCP_PORT before starting HTTP')
}

const pendingInstances = new Map<string, McpRuntime>()
const handler = createHttpMcpHandler({
  allowedHosts: [`127.0.0.1:${port}`],
  authenticate: (request) =>
    request.headers.authorization === `Bearer ${token}` ? { subject: 'alice' } : null,
  createOptions: ({ subject }) => createNoteOptions(subject),
  onSession: (id, instance) => {
    pendingInstances.set(id, instance)
    process.stderr.write(`session ${id} connected\n`)
  },
})
const server = createServer((request, response) => {
  void handler.handle(request, response)
})
server.listen(port, '127.0.0.1', () => {
  process.stderr.write(`MCP listening at http://127.0.0.1:${port}/mcp\n`)
})

// Host-only approval example: review pending arguments before typing `approve <id>`.
const commands = createInterface({ input: process.stdin })
commands.on('line', (line) => {
  const [action, id] = line.trim().split(' ')
  const instance = pendingInstances.get(id ?? '')
  if (!instance?.pending() || !['approve', 'reject'].includes(action ?? '')) {
    process.stderr.write('Expected approve <session-id> or reject <session-id>\n')
    return
  }

  process.stderr.write(`pending for ${id}: ${JSON.stringify(instance.pending())}\n`)
  if (action === 'reject') {
    instance.reject()
    process.stderr.write('rejected\n')
    return
  }

  void instance
    .confirm()
    .then((result) => {
      process.stderr.write(`confirmation result: ${result.status}\n`)
    })
    .catch(() => {
      process.stderr.write('Could not confirm; check the current session state\n')
    })
})

const sweep = setInterval(() => handler.sweep(), 60_000)
process.on('SIGINT', () => {
  clearInterval(sweep)
  commands.close()
  void handler.close().then(() => server.close())
})
