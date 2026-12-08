import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { WebSocket } from 'ws'
import { createPlaygroundBridge } from '../dist/bridge.js'

const origin = 'http://127.0.0.1:5173'
const catalog = {
  type: 'catalog',
  tools: [
    {
      name: 'project.navigate',
      description: 'Navigate through Core.',
      parameters: {
        type: 'object',
        properties: { projectId: { type: 'string', minLength: 1 } },
        required: ['projectId'],
        additionalProperties: false,
      },
    },
    {
      name: 'project.delete',
      description: 'Requires host approval.',
      parameters: {
        type: 'object',
        properties: { projectId: { type: 'string', minLength: 1 } },
        required: ['projectId'],
        additionalProperties: false,
      },
    },
  ],
}

async function setup(callTimeoutMs) {
  const bridge = createPlaygroundBridge(0, callTimeoutMs)
  await new Promise((resolve) => bridge.server.listen(0, '127.0.0.1', resolve))
  const address = bridge.server.address()
  assert(address && typeof address !== 'string')
  const host = `127.0.0.1:${address.port}`
  const endpoint = `http://${host}/mcp`
  const sockets = []
  const clients = []

  async function tab() {
    const socket = new WebSocket(`ws://${host}/pair`, { origin })
    sockets.push(socket)
    const pairedMessage = nextMessage(socket)
    await once(socket, 'open')
    const paired = await pairedMessage
    assert.equal(paired.type, 'paired')
    socket.send(JSON.stringify(catalog))

    return { socket, code: paired.code }
  }

  async function client(code) {
    let credential = code
    const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
      authProvider: { token: async () => credential },
      fetch: async (input, init) => {
        const response = await fetch(input, init)
        const sessionToken = response.headers.get('x-playground-session-token')
        if (sessionToken && response.ok) credential = sessionToken

        return response
      },
    })
    const instance = new Client({ name: 'bridge-test', version: '0.1.0' })
    clients.push(instance)
    await instance.connect(transport)

    return {
      instance,
      transport,
      get credential() {
        return credential
      },
    }
  }

  async function close() {
    for (const socket of sockets) socket.terminate()
    await bridge.close()
    for (const instance of clients) await instance.close()
  }

  return { host, endpoint, tab, client, close }
}

function nextMessage(socket) {
  return new Promise((resolve, reject) => {
    socket.once('message', (message) => {
      try {
        resolve(JSON.parse(message.toString()))
      } catch (error) {
        reject(error)
      }
    })
    socket.once('close', () => reject(new Error('Tab closed before message')))
  })
}

async function call(tab, client, name, args, status) {
  const request = client.callTool({ name, arguments: args })
  const message = await nextMessage(tab.socket)
  assert.equal(message.type, 'call')
  assert.equal(message.name, name)
  assert.deepEqual(message.args, args)
  tab.socket.send(
    JSON.stringify({
      type: 'result',
      id: message.id,
      status: {
        status,
        completedCount: status === 'completed' ? 1 : 0,
        unattemptedCount: status === 'invalid_plan' ? 1 : 0,
      },
    }),
  )

  return request
}

test('pairing rotates credentials, isolates tabs, forwards tools and host-only approval', async () => {
  const bridge = await setup()
  try {
    const first = await bridge.tab()
    const second = await bridge.tab()
    const wrongOrigin = new WebSocket(`ws://${bridge.host}/pair`, {
      origin: 'http://evil.test',
    })
    await assert.rejects(once(wrongOrigin, 'open'))

    const unauthorized = await fetch(bridge.endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${first.code}`, host: 'localhost:3002' },
    })
    assert.equal(unauthorized.status, 403)
    const browserOrigin = await fetch(bridge.endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${first.code}`, origin },
    })
    assert.equal(browserOrigin.status, 403)
    const invalidCode = await fetch(bridge.endpoint, {
      method: 'POST',
      headers: { authorization: 'Bearer invalid' },
    })
    assert.equal(invalidCode.status, 401)

    const a = await bridge.client(first.code)
    const b = await bridge.client(second.code)
    assert.notEqual(a.transport.sessionId, b.transport.sessionId)
    assert.notEqual(a.credential, first.code)
    assert.deepEqual(
      (await a.instance.listTools()).tools.map(({ name }) => name),
      ['project.navigate', 'project.delete'],
    )
    const reused = await fetch(bridge.endpoint, {
      headers: {
        authorization: `Bearer ${first.code}`,
        'mcp-session-id': a.transport.sessionId,
      },
    })
    assert.equal(reused.status, 403)
    const crossed = await fetch(bridge.endpoint, {
      headers: {
        authorization: `Bearer ${b.credential}`,
        'mcp-session-id': a.transport.sessionId,
      },
    })
    assert.equal(crossed.status, 403)
    const wrongSession = await fetch(bridge.endpoint, {
      headers: {
        authorization: `Bearer ${a.credential}`,
        'mcp-session-id': b.transport.sessionId,
      },
    })
    assert.equal(wrongSession.status, 403)

    const pending = await call(
      first,
      a.instance,
      'project.delete',
      { projectId: 'atlas' },
      'pending',
    )
    assert.equal(pending.structuredContent.status, 'pending')
    assert.equal(
      (
        await call(
          second,
          b.instance,
          'project.navigate',
          { projectId: 'atlas' },
          'completed',
        )
      ).structuredContent.status,
      'completed',
    )
    assert.equal(
      (
        await call(
          first,
          a.instance,
          'project.delete',
          { projectId: '' },
          'invalid_plan',
        )
      ).isError,
      true,
    )
    const denied = await call(
      first,
      a.instance,
      'project.delete',
      { projectId: 'atlas' },
      'rejected',
    )
    assert.equal(denied.structuredContent.status, 'rejected')
    const unknown = await a.instance.callTool({
      name: 'project.approve',
      arguments: {},
    })
    assert.equal(unknown.isError, true)

    first.socket.close()
    await once(first.socket, 'close')
    const disconnected = await fetch(bridge.endpoint, {
      headers: {
        authorization: `Bearer ${a.credential}`,
        'mcp-session-id': a.transport.sessionId,
      },
    })
    assert.notEqual(disconnected.status, 200)
    assert.equal(
      (
        await call(
          second,
          b.instance,
          'project.navigate',
          { projectId: 'atlas' },
          'completed',
        )
      ).structuredContent.status,
      'completed',
    )
  } finally {
    await bridge.close()
  }
})

test('client cancellation forwards cancel to browser and releases active call', async () => {
  const bridge = await setup()
  try {
    const tab = await bridge.tab()
    const { instance } = await bridge.client(tab.code)
    const abort = new AbortController()
    const request = instance.callTool(
      { name: 'project.navigate', arguments: { projectId: 'atlas' } },
      { signal: abort.signal },
    )
    const message = await nextMessage(tab.socket)
    assert.equal(message.type, 'call')
    abort.abort()
    await assert.rejects(request)
    const cancellation = await nextMessage(tab.socket)
    assert.deepEqual(cancellation, { type: 'cancel', id: message.id })
    tab.socket.send(
      JSON.stringify({
        type: 'result',
        id: message.id,
        status: { status: 'cancelled', completedCount: 0, unattemptedCount: 1 },
      }),
    )
    await new Promise((resolve) => setTimeout(resolve, 10))
    const result = await call(
      tab,
      instance,
      'project.navigate',
      { projectId: 'atlas' },
      'completed',
    )
    assert.equal(result.structuredContent.status, 'completed')
  } finally {
    await bridge.close()
  }
})

test('a silent browser times out and cannot continue using its session', async () => {
  const bridge = await setup(30)
  try {
    const tab = await bridge.tab()
    const { instance, credential, transport } = await bridge.client(tab.code)
    const request = instance.callTool(
      { name: 'project.navigate', arguments: { projectId: 'atlas' } },
      { timeout: 500 },
    )
    assert.equal((await nextMessage(tab.socket)).type, 'call')
    await new Promise((resolve) => setTimeout(resolve, 75))
    if (tab.socket.readyState !== WebSocket.CLOSED) await once(tab.socket, 'close')
    await assert.rejects(request, {
      message: /Browser tab unavailable|Request timed out|closed/i,
    })
    const closedSession = await fetch(bridge.endpoint, {
      headers: {
        authorization: `Bearer ${credential}`,
        'mcp-session-id': transport.sessionId,
      },
    })
    assert.notEqual(closedSession.status, 200)
  } finally {
    await bridge.close()
  }
})
