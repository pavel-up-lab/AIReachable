import { CapabilityRuntime } from '@aireachable/core'
import type { RuntimeOptions, RuntimeStatus } from '@aireachable/core'
import { Server } from '@modelcontextprotocol/server'
import type { Tool } from '@modelcontextprotocol/server'

const EMPTY_ARGUMENTS = {
  type: 'object',
  properties: {},
  additionalProperties: true,
} as const

export type McpRuntime = {
  server: Server
  close(): Promise<void>
  /** Host-only: inspect pending arguments locally before deciding. */
  pending(): Extract<RuntimeStatus, { status: 'pending' }> | null
  /** Host-only: confirm after explicit review in the application, never from MCP. */
  confirm(signal?: AbortSignal): Promise<RuntimeStatus>
  /** Host-only: decline the pending action. */
  reject(): RuntimeStatus
}

export type McpRuntimeOptions = RuntimeOptions

function toolParameters(name: string, parameters: unknown): Tool['inputSchema'] {
  if (parameters === undefined) return EMPTY_ARGUMENTS

  const isObjectSchema =
    parameters !== null &&
    typeof parameters === 'object' &&
    !Array.isArray(parameters) &&
    (parameters as { type?: unknown }).type === 'object'

  if (!isObjectSchema) {
    throw new TypeError(`${name}: MCP tools require an object parameters schema`)
  }

  // Core has already copied and bounded this inert JSON-shaped guidance.
  return parameters as Tool['inputSchema']
}

function publicResult(status: RuntimeStatus) {
  const result = {
    status: status.status,
    completedCount: status.completed.length,
    unattemptedCount: status.unattempted.length,
    ...(status.status === 'failed' && status.failed.outcomeUnknown
      ? { outcomeUnknown: true }
      : {}),
  }

  return {
    content: [{ type: 'text' as const, text: JSON.stringify(result) }],
    structuredContent: result,
    ...(status.status === 'failed' ||
    status.status === 'invalid_plan' ||
    status.status === 'stale_planning' ||
    status.status === 'context_error' ||
    status.status === 'cancelled'
      ? { isError: true }
      : {}),
  }
}

/**
 * One isolated Core runtime per MCP connection. MCP tools submit single-step
 * proposals; no tool can call capability.execute or approve a pending plan.
 */
export function createMcpRuntime(options: McpRuntimeOptions): McpRuntime {
  const runtime = new CapabilityRuntime(options)
  const guidance = runtime.describe().capabilities
  const tools: Tool[] = guidance.map(({ name, description, parameters }) => {
    return {
      name,
      description:
        description +
        ' Changes may require approval in the host; pending does not mean approved. Do not retry a pending action.',
      inputSchema: toolParameters(name, parameters),
    }
  })
  const names = new Set(tools.map((tool) => tool.name))
  const server = new Server(
    { name: '@aireachable/mcp', version: '0.1.0' },
    { capabilities: { tools: {} } },
  )
  let pendingStatus: Extract<RuntimeStatus, { status: 'pending' }> | null = null
  let acceptingCalls = true

  server.setRequestHandler('tools/list', async () => ({ tools }))
  server.setRequestHandler('tools/call', async (request, context) => {
    if (!acceptingCalls) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Runtime unavailable' }],
      }
    }

    const name = request.params.name
    if (!names.has(name)) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Unknown capability' }],
      }
    }

    try {
      const result = await runtime.submit(
        { steps: [{ capability: name, args: request.params.arguments ?? {} }] },
        context.mcpReq.signal,
      )
      pendingStatus = result.status === 'pending' ? result : null

      return publicResult(result)
    } catch {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: 'Runtime unavailable; resolve the pending action in the host',
          },
        ],
      }
    }
  })

  return {
    server,
    pending: () => pendingStatus,
    close() {
      acceptingCalls = false

      return server.close()
    },
    async confirm(signal) {
      const result = await runtime.confirm(signal)
      pendingStatus = result.status === 'pending' ? result : null

      return result
    },
    reject() {
      const result = runtime.reject()
      pendingStatus = null

      return result
    },
  }
}
