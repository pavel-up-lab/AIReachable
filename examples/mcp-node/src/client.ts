import { createInterface } from 'node:readline/promises'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const token = process.env.MCP_TOKEN
if (!token) throw new Error('Set MCP_TOKEN before connecting')

const port = process.env.MCP_PORT ?? '3000'
const transport = new StreamableHTTPClientTransport(
  new URL(`http://127.0.0.1:${port}/mcp`),
  { requestInit: { headers: { authorization: `Bearer ${token}` } } },
)
const client = new Client({ name: 'aireachable-example', version: '0.1.0' })
try {
  await client.connect(transport)
  console.log((await client.listTools()).tools.map(({ name }) => name))
  console.log(await client.callTool({ name: 'note.read', arguments: { id: 'n1' } }))
  const pending = await client.callTool({
    name: 'note.archive',
    arguments: { id: 'n1' },
  })
  console.log(pending)

  if (
    pending.structuredContent &&
    typeof pending.structuredContent === 'object' &&
    'status' in pending.structuredContent &&
    pending.structuredContent.status === 'pending'
  ) {
    console.log(`Session ID for host approval: ${transport.sessionId}`)
    const prompt = createInterface({ input: process.stdin, output: process.stdout })
    try {
      await prompt.question(
        'In the server terminal, approve or reject this session; then press Enter here.',
      )
    } finally {
      prompt.close()
    }
  }
} finally {
  await client.close()
}
