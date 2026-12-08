import { Server } from '@modelcontextprotocol/server'
import type { Tool } from '@modelcontextprotocol/server'

export type BrowserResult = {
  status: string
  completedCount: number
  unattemptedCount: number
  outcomeUnknown?: boolean
}

export function createBridgeTools(
  tools: Tool[],
  submit: (name: string, args: unknown, signal: AbortSignal) => Promise<BrowserResult>,
) {
  const server = new Server(
    { name: '@aireachable/playground-browser-bridge', version: '0.1.0' },
    { capabilities: { tools: {} } },
  )
  const names = new Set(tools.map(({ name }) => name))
  server.setRequestHandler('tools/list', async () => ({ tools }))
  server.setRequestHandler('tools/call', async (request, context) => {
    if (!names.has(request.params.name)) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Unknown capability' }],
      }
    }

    try {
      const result = await submit(
        request.params.name,
        request.params.arguments ?? {},
        context.mcpReq.signal,
      )
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result) }],
        structuredContent: result,
        ...([
          'failed',
          'invalid_plan',
          'stale_planning',
          'context_error',
          'cancelled',
        ].includes(result.status)
          ? { isError: true }
          : {}),
      }
    } catch {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Browser tab unavailable' }],
      }
    }
  })

  return server
}
