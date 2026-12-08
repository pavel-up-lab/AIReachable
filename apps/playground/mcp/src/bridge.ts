import { randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node'
import type { Tool } from '@modelcontextprotocol/server'
import { createBridgeTools } from './bridge-tools.js'
import type { BrowserResult } from './bridge-tools.js'

const PAIR_PATH = '/pair'
const MCP_PATH = '/mcp'
const MAX_MESSAGE_BYTES = 64 * 1024
const MAX_TOOLS = 64
const MAX_INITIALIZE_BYTES = 64 * 1024
const CALL_TIMEOUT_MS = 30_000
const PAIR_TTL_MS = 5 * 60_000
const CODE_PATTERN = /^[a-f0-9]{32}$/
const TOOL_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9._-]{0,127}$/

type PendingCall = {
  resolve(status: BrowserResult): void
  reject(error: Error): void
  timer: ReturnType<typeof setTimeout>
}

type BrowserTab = {
  socket: WebSocket
  code: string
  expiresAt: number
  tools?: Tool[]
  sessionId?: string
  sessionToken?: string
  pendingCalls: Map<string, PendingCall>
  activeCall: boolean
  cancelledCallId?: string
  cancellationTimer?: ReturnType<typeof setTimeout>
  expiredTimer: ReturnType<typeof setTimeout>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isStatus(value: unknown): value is BrowserResult {
  const statuses = [
    'completed',
    'pending',
    'failed',
    'rejected',
    'invalid_plan',
    'no_changes',
    'planner_error',
    'context_error',
    'stale_planning',
    'cancelled',
  ]

  return (
    isRecord(value) &&
    statuses.includes(value.status as string) &&
    Number.isSafeInteger(value.completedCount) &&
    (value.completedCount as number) >= 0 &&
    Number.isSafeInteger(value.unattemptedCount) &&
    (value.unattemptedCount as number) >= 0 &&
    (value.outcomeUnknown === undefined || typeof value.outcomeUnknown === 'boolean') &&
    Object.keys(value).every((key) =>
      ['status', 'completedCount', 'unattemptedCount', 'outcomeUnknown'].includes(key),
    )
  )
}

function parseCredential(request: IncomingMessage): string | null {
  const authorization = request.headers.authorization
  if (!authorization?.startsWith('Bearer ')) return null

  const credential = authorization.slice('Bearer '.length)
  return CODE_PATTERN.test(credential) ? credential : null
}

type BrowserTool = {
  name: string
  description: string
  parameters: Tool['inputSchema']
}

function isJsonValue(value: unknown, depth = 0): boolean {
  if (depth > 20) return false
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every((item) => isJsonValue(item, depth + 1))

  return (
    isRecord(value) &&
    Object.values(value).every((item) => isJsonValue(item, depth + 1))
  )
}

function isCatalog(value: unknown): value is { type: 'catalog'; tools: BrowserTool[] } {
  if (!isRecord(value) || value.type !== 'catalog' || !Array.isArray(value.tools))
    return false

  if (value.tools.length < 1 || value.tools.length > MAX_TOOLS) return false

  const names = new Set<string>()
  for (const tool of value.tools) {
    if (
      !isRecord(tool) ||
      typeof tool.name !== 'string' ||
      !TOOL_NAME_PATTERN.test(tool.name) ||
      names.has(tool.name) ||
      typeof tool.description !== 'string' ||
      !tool.description.trim() ||
      !isRecord(tool.parameters) ||
      tool.parameters.type !== 'object' ||
      !isJsonValue(tool.parameters)
    ) {
      return false
    }

    names.add(tool.name)
  }

  return true
}

function rejectUpgrade(socket: Duplex, status: number): void {
  socket.end(`HTTP/1.1 ${status} Rejected\r\nConnection: close\r\n\r\n`)
}

async function readInitialize(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let length = 0

  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    length += bytes.length
    if (length > MAX_INITIALIZE_BYTES) throw new Error('Initialize request too large')
    chunks.push(bytes)
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

/** Host-only local bridge: one paired MCP session owns one explicitly enabled browser tab. */
export function createPlaygroundBridge(port: number, callTimeoutMs = CALL_TIMEOUT_MS) {
  const expectedHost = () => {
    const address = server.address()
    return `127.0.0.1:${address && typeof address !== 'string' ? address.port : port}`
  }
  const allowedOrigin = process.env.PLAYGROUND_BRIDGE_ORIGIN ?? 'http://127.0.0.1:5173'
  const tabs = new Map<string, BrowserTab>()
  const consumedCodes = new Map<string, BrowserTab>()
  const pendingSessions = new Set<NodeStreamableHTTPServerTransport>()
  const activeRequests = new Set<ServerResponse>()
  const sessions = new Map<
    string,
    { tab: BrowserTab; transport: NodeStreamableHTTPServerTransport }
  >()
  const websocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    perMessageDeflate: false,
  })
  const initializing = new Set<BrowserTab>()

  function disconnect(tab: BrowserTab): void {
    if (tabs.get(tab.code) !== tab && consumedCodes.get(tab.code) !== tab) return

    tabs.delete(tab.code)
    consumedCodes.delete(tab.code)
    initializing.delete(tab)
    clearTimeout(tab.expiredTimer)
    if (tab.cancellationTimer) clearTimeout(tab.cancellationTimer)
    tab.sessionToken = undefined
    tab.activeCall = false
    for (const [id, pending] of tab.pendingCalls) {
      clearTimeout(pending.timer)
      pending.reject(new Error('Browser tab disconnected'))
      tab.pendingCalls.delete(id)
    }

    for (const [sessionId, session] of sessions) {
      if (session.tab === tab) {
        sessions.delete(sessionId)
        void session.transport.close()
      }
    }
  }

  function closeTab(tab: BrowserTab): void {
    disconnect(tab)
    tab.socket.close()
  }

  function callBrowser(
    tab: BrowserTab,
    name: string,
    args: unknown,
    signal?: AbortSignal,
  ): Promise<BrowserResult> {
    if (
      tab.activeCall ||
      consumedCodes.get(tab.code) !== tab ||
      tab.socket.readyState !== WebSocket.OPEN ||
      signal?.aborted
    ) {
      return Promise.reject(new Error('Browser tab unavailable'))
    }

    const id = randomUUID()
    tab.activeCall = true

    return new Promise((resolve, reject) => {
      const cleanup = () => {
        const pending = tab.pendingCalls.get(id)
        if (pending) clearTimeout(pending.timer)
        tab.pendingCalls.delete(id)
        signal?.removeEventListener('abort', abort)
      }
      const abort = () => {
        cleanup()
        tab.cancelledCallId = id
        reject(new Error('Call cancelled'))
        if (tab.socket.readyState === WebSocket.OPEN) {
          tab.socket.send(JSON.stringify({ type: 'cancel', id }))
        } else {
          closeTab(tab)
        }
        tab.cancellationTimer = setTimeout(() => {
          if (tab.cancelledCallId === id) closeTab(tab)
        }, callTimeoutMs)
      }
      const timer = setTimeout(() => {
        cleanup()
        reject(new Error('Browser response timed out'))
        closeTab(tab)
      }, callTimeoutMs)

      tab.pendingCalls.set(id, {
        timer,
        resolve: (status) => {
          cleanup()
          tab.activeCall = false
          resolve(status)
        },
        reject: (error) => {
          cleanup()
          reject(error)
        },
      })
      signal?.addEventListener('abort', abort, { once: true })
      try {
        tab.socket.send(JSON.stringify({ type: 'call', id, name, args }))
      } catch {
        closeTab(tab)
      }
    })
  }

  const server: HttpServer = createServer((request, response) => {
    void handle(request, response)
  })

  async function handle(request: IncomingMessage, response: ServerResponse) {
    activeRequests.add(response)
    response.once('close', () => activeRequests.delete(response))

    if (request.url !== MCP_PATH) {
      response.writeHead(404).end()
      return
    }

    if (
      request.headers.host !== expectedHost() ||
      request.headers.origin !== undefined ||
      request.socket.remoteAddress !== '127.0.0.1'
    ) {
      response.writeHead(403).end()
      return
    }

    const presentedToken = parseCredential(request)
    const sessionId = request.headers['mcp-session-id']
    if (!presentedToken) {
      response.writeHead(401).end()
      return
    }

    if (sessionId !== undefined && typeof sessionId !== 'string') {
      response.writeHead(400).end()
      return
    }

    if (sessionId) {
      const session = sessions.get(sessionId)
      if (!session) {
        response.writeHead(404).end()
        return
      }

      const { tab } = session
      if (
        tab.sessionToken !== presentedToken ||
        tab.socket.readyState !== WebSocket.OPEN
      ) {
        response.writeHead(403).end()
        return
      }

      void session.transport.handleRequest(request, response).catch(() => {
        if (!response.headersSent) response.writeHead(500).end()
      })
      return
    }

    const tab = tabs.get(presentedToken)
    if (!tab || tab.socket.readyState !== WebSocket.OPEN) {
      response.writeHead(401).end()
      return
    }

    if (
      request.method !== 'POST' ||
      typeof request.headers['content-type'] !== 'string' ||
      !request.headers['content-type'].startsWith('application/json') ||
      tab.sessionId ||
      presentedToken !== tab.code ||
      tab.expiresAt < Date.now() ||
      !tab.tools
    ) {
      response.writeHead(403).end()
      return
    }

    if (initializing.has(tab)) {
      response.writeHead(409).end()
      return
    }

    initializing.add(tab)
    let body: unknown
    try {
      body = await readInitialize(request)
    } catch {
      initializing.delete(tab)
      response.writeHead(400).end()
      return
    }

    if (
      !isRecord(body) ||
      body.method !== 'initialize' ||
      tab.socket.readyState !== WebSocket.OPEN
    ) {
      initializing.delete(tab)
      response.writeHead(400).end()
      return
    }

    if (!tab.tools || !tabs.has(tab.code)) {
      initializing.delete(tab)
      response.writeHead(403).end()
      return
    }

    let mcpServer: ReturnType<typeof createBridgeTools>
    try {
      mcpServer = createBridgeTools(tab.tools, (name, args, signal) =>
        callBrowser(tab, name, args, signal),
      )
    } catch {
      initializing.delete(tab)
      closeTab(tab)
      response.writeHead(400).end()
      return
    }
    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      onsessioninitialized: (id) => {
        tab.sessionId = id
        clearTimeout(tab.expiredTimer)
        tabs.delete(tab.code)
        consumedCodes.set(tab.code, tab)
        sessions.set(id, { tab, transport })
        tab.sessionToken = randomBytes(16).toString('hex')
        response.setHeader('X-Playground-Session-Token', tab.sessionToken)
      },
    })
    pendingSessions.add(transport)
    transport.onclose = () => {
      pendingSessions.delete(transport)
      if (tab.sessionId) sessions.delete(tab.sessionId)
      closeTab(tab)
      void mcpServer.close()
    }
    void mcpServer
      .connect(transport)
      .then(() => transport.handleRequest(request, response, body))
      .catch(() => {
        void transport.close()
        if (!response.headersSent) response.writeHead(500).end()
      })
      .finally(() => {
        pendingSessions.delete(transport)
        initializing.delete(tab)
        if (!tab.sessionId) void transport.close()
      })
  }

  server.on('upgrade', (request, socket, head) => {
    const permitted =
      request.url === PAIR_PATH &&
      request.headers.host === expectedHost() &&
      request.headers.origin === allowedOrigin &&
      request.socket.remoteAddress === '127.0.0.1'

    if (!permitted) {
      rejectUpgrade(socket, 403)
      return
    }

    websocketServer.handleUpgrade(request, socket, head, (socket) => {
      const code = randomBytes(16).toString('hex')
      const tab: BrowserTab = {
        socket,
        code,
        expiresAt: Date.now() + PAIR_TTL_MS,
        pendingCalls: new Map(),
        activeCall: false,
        expiredTimer: setTimeout(() => {
          if (!tab.sessionId) closeTab(tab)
        }, PAIR_TTL_MS),
      }
      tabs.set(code, tab)
      socket.send(JSON.stringify({ type: 'paired', code }))
      socket.on('message', (message) => {
        let response: unknown
        try {
          response = JSON.parse(message.toString()) as unknown
        } catch {
          closeTab(tab)
          return
        }

        if (isCatalog(response)) {
          if (tab.tools || tab.sessionId) {
            closeTab(tab)
            return
          }

          tab.tools = response.tools.map(({ name, description, parameters }) => ({
            name,
            description,
            inputSchema: parameters,
          }))
          return
        }

        if (isRecord(response) && response.type === 'catalog') {
          closeTab(tab)
          return
        }

        if (!isRecord(response) || response.type !== 'result') return
        const pending =
          typeof response.id === 'string' ? tab.pendingCalls.get(response.id) : null
        if (!pending) {
          if (response.id === tab.cancelledCallId) {
            tab.activeCall = false
            tab.cancelledCallId = undefined
            if (tab.cancellationTimer) clearTimeout(tab.cancellationTimer)
            tab.cancellationTimer = undefined
          }
          return
        }

        if (isStatus(response.status)) pending.resolve(response.status)
        else closeTab(tab)
      })
      socket.on('close', () => disconnect(tab))
      socket.on('error', () => disconnect(tab))
    })
  })

  return {
    server,
    async close() {
      for (const tab of [...tabs.values(), ...consumedCodes.values()]) closeTab(tab)
      await Promise.all(
        [...sessions.values()].map(({ transport }) => transport.close()),
      )
      await Promise.all([...pendingSessions].map((transport) => transport.close()))
      for (const response of activeRequests) response.destroy()
      websocketServer.close()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}
