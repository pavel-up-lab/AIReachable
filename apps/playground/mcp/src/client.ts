import { createInterface } from 'node:readline/promises'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const token = process.env.PLAYGROUND_MCP_TOKEN
if (!token) throw new Error('Set PLAYGROUND_MCP_TOKEN')

const port = process.env.PLAYGROUND_MCP_PORT ?? '3001'
const transport = new StreamableHTTPClientTransport(
  new URL(`http://127.0.0.1:${port}/mcp`),
  { requestInit: { headers: { authorization: `Bearer ${token}` } } },
)
const client = new Client({ name: 'playground-demo-client', version: '0.1.0' })

try {
  await client.connect(transport)
  const tools = await client.listTools()
  console.log('Available tools:', tools.tools.map(({ name }) => name).join(', '))
  console.log(
    'Open Atlas:',
    await client.callTool({
      name: 'project.navigate',
      arguments: { projectId: 'atlas' },
    }),
  )
  const pending = await client.callTool({
    name: 'project.delete',
    arguments: { projectId: 'atlas' },
  })
  console.log('Delete Atlas:', pending)

  if (
    pending.structuredContent &&
    typeof pending.structuredContent === 'object' &&
    'status' in pending.structuredContent &&
    pending.structuredContent.status === 'pending'
  ) {
    console.log(`Session ID: ${transport.sessionId}`)
    const prompt = createInterface({ input: process.stdin, output: process.stdout })
    try {
      await prompt.question(
        'Review and approve/reject in the server terminal, then press Enter here.',
      )
    } finally {
      prompt.close()
    }
  }
} finally {
  await client.close()
}
