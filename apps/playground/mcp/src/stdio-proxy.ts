import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { Server } from '@modelcontextprotocol/server'
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'

const CODE_PATTERN = /^[a-f0-9]{32}$/
const DEFAULT_PORT = 3002

export type PlaygroundProxyOptions = {
  code: string
  port?: number
}

/**
 * One stdio client owns one paired browser tab. Keep the session credential
 * inside this process; never expose it as an MCP tool or write it to stdout.
 */
export async function connectPlaygroundProxy(options: PlaygroundProxyOptions) {
  const { code, port = DEFAULT_PORT } = options
  if (!CODE_PATTERN.test(code)) throw new Error('Invalid playground pairing code')
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
    throw new Error('Invalid PLAYGROUND_BRIDGE_PORT')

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
  const browser = new Client({ name: 'playground-stdio-proxy', version: '0.1.0' })
  await browser.connect(transport)

  const server = new Server(
    { name: '@aireachable/playground-browser', version: '0.1.0' },
    { capabilities: { tools: {} } },
  )

  server.setRequestHandler('tools/list', async () => browser.listTools())
  server.setRequestHandler('tools/call', async (request, context) =>
    browser.callTool(request.params, { signal: context.mcpReq.signal }),
  )
  server.onclose = () => {
    void browser.close()
  }
  browser.onclose = () => {
    void server.close()
  }

  try {
    await server.connect(new StdioServerTransport())
  } catch (error) {
    await browser.close()
    throw error
  }

  return { server, browser }
}
