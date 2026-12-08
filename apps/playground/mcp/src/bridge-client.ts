import { createInterface } from 'node:readline/promises'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const port = process.env.PLAYGROUND_BRIDGE_PORT ?? '3002'
const prompt = createInterface({ input: process.stdin, output: process.stdout })
const code = (
  process.env.PLAYGROUND_PAIR_CODE ?? (await prompt.question('Pairing code: '))
).trim()

if (!/^[a-f0-9]{32}$/.test(code)) {
  prompt.close()
  throw new Error('Invalid pairing code')
}

let credential = code
const transport = new StreamableHTTPClientTransport(
  new URL(`http://127.0.0.1:${port}/mcp`),
  {
    authProvider: { token: async () => credential },
    fetch: async (input, init) => {
      const response = await fetch(input, init)
      const sessionToken = response.headers.get('x-playground-session-token')
      if (sessionToken && response.ok) credential = sessionToken

      return response
    },
  },
)
const client = new Client({ name: 'playground-browser-client', version: '0.1.0' })

try {
  await client.connect(transport)
  console.log('Paired browser tab; MCP session:', transport.sessionId)
  console.log(
    'Available tools:',
    (await client.listTools()).tools.map(({ name }) => name).join(', '),
  )
  console.log(
    'Open Atlas:',
    await client.callTool({
      name: 'project.navigate',
      arguments: { projectId: 'atlas' },
    }),
  )
  console.log(
    'Delete Atlas (pending until browser approval):',
    await client.callTool({
      name: 'project.delete',
      arguments: { projectId: 'atlas' },
    }),
  )
  await prompt.question('Review in the browser, then press Enter to disconnect.')
} finally {
  await client.close()
  prompt.close()
}
