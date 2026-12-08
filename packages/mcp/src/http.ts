import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node'
import type { McpRuntime, McpRuntimeOptions } from './tools.js'
import { createMcpRuntime } from './tools.js'

const SESSION_HEADER = 'mcp-session-id'
const DEFAULT_SESSION_LIMIT = 100
const DEFAULT_SESSION_IDLE_MS = 30 * 60_000
const MAX_BODY_BYTES = 1024 * 1024

export type HttpIdentity = { subject: string }

export type HttpMcpOptions = {
  /** Application-provided authentication; must reject invalid credentials. */
  authenticate(
    request: IncomingMessage,
  ): Promise<HttpIdentity | null> | HttpIdentity | null
  /** Supply fresh capabilities and context bound to this authenticated subject. */
  createOptions(identity: HttpIdentity): McpRuntimeOptions
  /** Hostnames this endpoint accepts; include the port for non-default ports. */
  allowedHosts: readonly string[]
  /** Optional browser origins. A missing Origin is allowed for native MCP clients. */
  allowedOrigins?: readonly string[]
  /** Called by the host for review; do not expose this callback via the MCP endpoint. */
  onSession?(sessionId: string, instance: McpRuntime, identity: HttpIdentity): void
  maxSessions?: number
  idleMs?: number
}

type Session = {
  identity: HttpIdentity
  transport: NodeStreamableHTTPServerTransport
  instance: McpRuntime
  lastActive: number
  activeResponses: number
}

function isInitializeRequest(body: unknown): boolean {
  return (
    !!body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    (body as { method?: unknown }).method === 'initialize'
  )
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let length = 0
  const chunks: Buffer[] = []

  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    length += bytes.length
    if (length > MAX_BODY_BYTES) throw new Error('request body too large')
    chunks.push(bytes)
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

function reply(response: ServerResponse, status: number): void {
  response.writeHead(status).end()
}

/** Authenticated, stateful Streamable HTTP endpoint with subject-bound sessions. */
export function createHttpMcpHandler(config: HttpMcpOptions) {
  if (!config.allowedHosts.length) {
    throw new TypeError('allowedHosts must contain at least one exact hostname')
  }

  const maxSessions = config.maxSessions ?? DEFAULT_SESSION_LIMIT
  const idleMs = config.idleMs ?? DEFAULT_SESSION_IDLE_MS
  if (!Number.isSafeInteger(maxSessions) || maxSessions < 1)
    throw new TypeError('maxSessions must be positive')
  if (!Number.isSafeInteger(idleMs) || idleMs < 1)
    throw new TypeError('idleMs must be positive')

  const sessions = new Map<string, Session>()
  let initializing = 0

  async function close(): Promise<void> {
    await Promise.all(
      [...sessions.values()].map(async ({ transport, instance }) => {
        await transport.close()
        await instance.close()
      }),
    )
    sessions.clear()
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const host = request.headers.host
    const origin = request.headers.origin
    const invalidHost = !host || !config.allowedHosts.includes(host)
    const invalidOrigin = !!origin && !config.allowedOrigins?.includes(origin)

    if (invalidHost || invalidOrigin) return reply(response, 403)

    let identity: HttpIdentity | null
    try {
      identity = await config.authenticate(request)
    } catch {
      identity = null
    }

    if (!identity || typeof identity.subject !== 'string' || !identity.subject) {
      return reply(response, 401)
    }

    const sessionIdHeader = request.headers[SESSION_HEADER]
    if (typeof sessionIdHeader !== 'string' && sessionIdHeader !== undefined) {
      return reply(response, 400)
    }
    const sessionId = sessionIdHeader
    const session = sessionId ? sessions.get(sessionId) : undefined

    if (sessionId && !session) return reply(response, 404)
    if (session && session.identity.subject !== identity.subject)
      return reply(response, 403)

    if (session) {
      if (request.method === 'DELETE' && session.instance.pending()) {
        return reply(response, 409)
      }

      session.activeResponses++
      response.once('close', () => {
        session.activeResponses--
        session.lastActive = Date.now()
      })
      session.lastActive = Date.now()
      try {
        await session.transport.handleRequest(request, response)
      } catch {
        if (!response.headersSent) reply(response, 500)
      }

      return
    }

    if (request.method !== 'POST') return reply(response, 400)

    let body: unknown
    try {
      body = await readJson(request)
    } catch {
      return reply(response, 400)
    }

    if (!isInitializeRequest(body)) return reply(response, 400)
    if (sessions.size + initializing >= maxSessions) return reply(response, 503)
    initializing++

    let instance: McpRuntime
    try {
      instance = createMcpRuntime(config.createOptions(identity))
    } catch {
      initializing--
      return reply(response, 503)
    }

    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      onsessioninitialized: (id) => {
        sessions.set(id, {
          identity,
          transport,
          instance,
          lastActive: Date.now(),
          activeResponses: 0,
        })
        config.onSession?.(id, instance, identity)
      },
    })
    transport.onclose = () => {
      if (transport.sessionId) sessions.delete(transport.sessionId)
      void instance.close()
    }

    try {
      await instance.server.connect(transport)
      await transport.handleRequest(request, response, body)
    } catch {
      await transport.close()
      if (!response.headersSent) reply(response, 500)
    } finally {
      initializing--
      if (!transport.sessionId) await transport.close()
    }
  }

  function sweep(): void {
    const expiredBefore = Date.now() - idleMs
    for (const session of sessions.values()) {
      if (
        session.activeResponses === 0 &&
        !session.instance.pending() &&
        session.lastActive < expiredBefore
      ) {
        void session.transport.close()
      }
    }
  }

  return { handle, close, sweep, sessionCount: () => sessions.size }
}
