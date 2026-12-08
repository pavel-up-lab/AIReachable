import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

test('real external MCP client connects to the stdio example', async () => {
  const client = new Client({ name: 'integration-client', version: '0.1.0' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/stdio.js'],
  })

  try {
    await client.connect(transport)
    const tools = await client.listTools()
    assert.deepEqual(
      tools.tools.map(({ name }) => name),
      ['note.read', 'note.archive'],
    )
    const read = await client.callTool({ name: 'note.read', arguments: { id: 'n1' } })
    assert.equal(read.structuredContent.status, 'completed')
    const archive = await client.callTool({
      name: 'note.archive',
      arguments: { id: 'n1' },
    })
    assert.equal(archive.structuredContent.status, 'pending')
  } finally {
    await client.close()
  }
})
