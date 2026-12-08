import { createServer, request as httpRequest } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { defineCapability } from '@aireachable/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHttpMcpHandler } from './http.js'
import type { HttpIdentity } from './http.js'
import type { McpRuntime } from './tools.js'

const servers: Array<{
  stop(): Promise<void>
  clients: Client[]
}> = []

afterEach(async () => {
  for (const { stop, clients } of servers.splice(0)) {
    for (const client of clients) await client.close()
    await stop()
  }
})

async function setup(options?: { maxSessions?: number; idleMs?: number }) {
  const execute = vi.fn()
  const instances = new Map<string, { instance: McpRuntime; identity: HttpIdentity }>()
  const capability = defineCapability({
    name: 'project.update',
    description: 'Update project',
    args: { title: { type: 'string' } },
    effect: 'backend',
    execute,
  })
  const clients: Client[] = []
  let host = ''
  const allowedHosts = ['']
  const endpoint = createHttpMcpHandler({
    allowedHosts,
    authenticate: (request) => {
      const credential = request.headers.authorization
      return credential === 'Bearer alice' || credential === 'Bearer bob'
        ? { subject: credential.slice('Bearer '.length) }
        : null
    },
    createOptions: (identity) => ({
      planner: { propose: async () => ({ steps: [] }) },
      getContext: () => ({ subject: identity.subject }),
      capabilities: [capability],
    }),
    onSession: (id, instance, identity) => {
      instances.set(id, { instance, identity })
    },
    ...options,
  })
  const server = createServer((request, response) => {
    void endpoint.handle(request, response)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`
  allowedHosts[0] = host
  const url = `http://${host}/mcp`
  const stop = async () => {
    await endpoint.close()
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  }
  servers.push({ stop, clients })

  async function connect(subject: string) {
    const transport = new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { authorization: `Bearer ${subject}` } },
    })
    const client = new Client({ name: `client-${subject}`, version: '1.0.0' })
    clients.push(client)
    await client.connect(transport)

    return { client, id: transport.sessionId! }
  }

  return { connect, endpoint, execute, instances, url, host }
}

describe('Streamable HTTP boundary', () => {
  it('authenticates every request and isolates sessions by principal', async () => {
    const { connect, instances, url } = await setup()
    const alice = await connect('alice')
    const bob = await connect('bob')

    expect(instances.size).toBe(2)
    expect(instances.get(alice.id)?.identity.subject).toBe('alice')
    expect(instances.get(bob.id)?.identity.subject).toBe('bob')
    expect(instances.get(alice.id)?.instance).not.toBe(instances.get(bob.id)?.instance)

    const unauthorized = await fetch(url, {
      method: 'GET',
      headers: { 'mcp-session-id': alice.id },
    })
    expect(unauthorized.status).toBe(401)

    const crossed = await fetch(url, {
      method: 'GET',
      headers: {
        'mcp-session-id': alice.id,
        authorization: 'Bearer bob',
      },
    })
    expect(crossed.status).toBe(403)

    const missing = await fetch(url, {
      method: 'GET',
      headers: {
        'mcp-session-id': 'not-a-session',
        authorization: 'Bearer alice',
      },
    })
    expect(missing.status).toBe(404)
  })

  it('requires local confirmation, guards pending sessions from eviction', async () => {
    const { connect, instances, execute, endpoint, url } = await setup({
      idleMs: 1,
    })
    const { client, id } = await connect('alice')
    const pending = await client.callTool({
      name: 'project.update',
      arguments: { title: 'private-title' },
    })

    expect(pending.structuredContent).toMatchObject({ status: 'pending' })
    expect(JSON.stringify(pending)).not.toContain('private-title')
    expect(instances.get(id)?.instance.pending()?.pending.step.args).toEqual({
      title: 'private-title',
    })
    expect(execute).not.toHaveBeenCalled()

    const deletePending = await fetch(url, {
      method: 'DELETE',
      headers: {
        'mcp-session-id': id,
        authorization: 'Bearer alice',
      },
    })
    expect(deletePending.status).toBe(409)
    await new Promise((resolve) => setTimeout(resolve, 5))
    endpoint.sweep()
    expect(endpoint.sessionCount()).toBe(1)

    expect((await instances.get(id)!.instance.confirm()).status).toBe('completed')
    expect(execute).toHaveBeenCalledOnce()
  })

  it('rejects disallowed hosts and origins before authentication', async () => {
    const { url } = await setup()
    const invalidHostStatus = await new Promise<number | undefined>(
      (resolve, reject) => {
        const request = httpRequest(
          url,
          { headers: { host: 'evil.example', authorization: 'Bearer alice' } },
          (response) => {
            response.resume()
            resolve(response.statusCode)
          },
        )
        request.on('error', reject).end()
      },
    )
    expect(invalidHostStatus).toBe(403)

    const invalidOrigin = await fetch(url, {
      headers: {
        origin: 'https://evil.example',
        authorization: 'Bearer alice',
      },
    })
    expect(invalidOrigin.status).toBe(403)
  })

  it('enforces session limits and invalid initialization requests', async () => {
    const { connect, url, endpoint } = await setup({ maxSessions: 1 })
    await connect('alice')
    expect(endpoint.sessionCount()).toBe(1)

    const invalid = await fetch(url, {
      method: 'POST',
      headers: { authorization: 'Bearer bob', 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'tools/list', id: 2 }),
    })
    expect(invalid.status).toBe(400)

    const second = await fetch(url, {
      method: 'POST',
      headers: { authorization: 'Bearer bob', 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        id: 3,
        params: {
          protocolVersion: '2025-03-26',
          clientInfo: { name: 'test', version: '1.0.0' },
          capabilities: {},
        },
      }),
    })
    expect(second.status).toBe(503)
  })
})
