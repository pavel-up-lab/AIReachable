import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import type { McpRuntimeOptions } from './tools.js'
import { createMcpRuntime } from './tools.js'

/** One local process = one Core runtime; stdout belongs exclusively to MCP. */
export async function connectStdio(options: McpRuntimeOptions) {
  const instance = createMcpRuntime(options)
  await instance.server.connect(new StdioServerTransport())

  return instance
}
