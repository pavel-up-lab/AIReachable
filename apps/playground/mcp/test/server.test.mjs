import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { createHttpMcpHandler } from '@aireachable/mcp'
import { createProjectOptions } from '../dist/projects.js'

test('playground MCP server uses separate Core-checked project state per session', async () => {
  const sessions = new Map()
  const allowedHosts = ['']
  const handler = createHttpMcpHandler({
    allowedHosts,
    authenticate: (request) =>
      request.headers.authorization === 'Bearer demo' ? { subject: 'demo' } : null,
    createOptions: () => createProjectOptions(),
    onSession: (id, instance) => sessions.set(id, instance),
  })
  const server = createServer((request, response) => {
    void handler.handle(request, response)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert(address && typeof address !== 'string')
  const host = `127.0.0.1:${address.port}`
  allowedHosts[0] = host
  const clients = []

  try {
    for (let index = 0; index < 2; index++) {
      const transport = new StreamableHTTPClientTransport(
        new URL(`http://${host}/mcp`),
        { requestInit: { headers: { authorization: 'Bearer demo' } } },
      )
      const client = new Client({ name: `client-${index}`, version: '0.1.0' })
      clients.push(client)
      await client.connect(transport)
    }

    const [first, second] = clients
    assert.deepEqual(
      (await first.listTools()).tools.map(({ name }) => name),
      [
        'project.navigate',
        'project.search',
        'project.filter',
        'project.show_list',
        'project.create',
        'project.edit',
        'project.delete',
        'project.add_task',
      ],
    )
    const pending = await first.callTool({
      name: 'project.delete',
      arguments: { projectId: 'atlas' },
    })
    assert.equal(pending.structuredContent.status, 'pending')
    const other = await second.callTool({
      name: 'project.navigate',
      arguments: { projectId: 'atlas' },
    })
    assert.equal(other.structuredContent.status, 'completed')
    assert.equal(sessions.size, 2)
    for (const instance of sessions.values()) {
      if (instance.pending()) instance.reject()
    }
  } finally {
    for (const client of clients) await client.close()
    await handler.close()
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  }
})
