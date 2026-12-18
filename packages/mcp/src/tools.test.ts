import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { defineCapability } from '@aireachable/core'
import type { Capability, RuntimeOptions } from '@aireachable/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMcpRuntime } from './tools.js'

const connections: Array<{
  client: Client
  instance: ReturnType<typeof createMcpRuntime>
}> = []

afterEach(async () => {
  for (const { client, instance } of connections.splice(0)) {
    await client.close()
    await instance.close()
  }
})

async function connect(options: RuntimeOptions) {
  const instance = createMcpRuntime(options)
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  connections.push({ client, instance })
  await instance.server.connect(serverTransport)
  await client.connect(clientTransport)

  return { client, instance }
}

function options(capabilities: Capability<unknown>[]): RuntimeOptions {
  return {
    capabilities,
    planner: { propose: async () => ({ steps: [] }) },
    getContext: () => ({ project: 'demo' }),
  }
}

const update = defineCapability({
  name: 'project.update',
  description: 'Update the project',
  args: { title: { type: 'string', minLength: 1 } },
  effect: 'backend',
  execute: vi.fn(),
})

describe('MCP capabilities through Core', () => {
  it('exports original tool names and argument JSON schemas', async () => {
    const { client } = await connect(options([update]))

    expect(await client.listTools()).toMatchObject({
      tools: [
        {
          name: 'project.update',
          inputSchema: update.parameters,
        },
      ],
    })
  })

  it('validates arguments, authorization and confirmation in Core', async () => {
    const execute = vi.fn()
    const authorize = vi.fn(() => false)
    const capability = defineCapability({
      name: 'project.secure',
      description: 'Secure edit',
      args: { title: { type: 'string' } },
      effect: 'backend',
      authorize,
      execute,
    })
    const { client, instance } = await connect(options([capability]))
    const invalid = await client.callTool({
      name: capability.name,
      arguments: { title: 12 },
    })

    expect(invalid.isError).toBe(true)
    expect(invalid.structuredContent).toMatchObject({ status: 'failed' })
    expect(authorize).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()

    const denied = await client.callTool({
      name: capability.name,
      arguments: { title: 'secret' },
    })
    expect(denied.structuredContent).toMatchObject({ status: 'failed' })
    expect(authorize).toHaveBeenCalledOnce()

    authorize.mockReturnValue(true)
    const pending = await client.callTool({
      name: capability.name,
      arguments: { title: 'secret' },
    })
    expect(pending.structuredContent).toMatchObject({
      status: 'pending',
      error: { code: 'INTERACTION_REQUIRED', outcome: 'not_started' },
    })
    expect(JSON.stringify(pending)).not.toContain('secret')
    expect(instance.pending()?.pending.step.args).toEqual({ title: 'secret' })
    expect(execute).not.toHaveBeenCalled()

    const busy = await client.callTool({
      name: capability.name,
      arguments: { title: 'again' },
    })
    expect(busy.isError).toBe(true)
    expect(busy.structuredContent).toBeUndefined()
    expect(execute).not.toHaveBeenCalled()

    expect(instance.reject().status).toBe('rejected')
    expect(instance.pending()).toBeNull()
    expect(execute).not.toHaveBeenCalled()

    const second = await client.callTool({
      name: capability.name,
      arguments: { title: 'approved' },
    })
    expect(second.structuredContent).toMatchObject({ status: 'pending' })
    expect((await instance.confirm()).status).toBe('completed')
    expect(instance.pending()).toBeNull()
    expect(execute).toHaveBeenCalledOnce()
  })

  it('runs opt-in unconfirmed actions but not unknown tools', async () => {
    const execute = vi.fn()
    const capability = defineCapability({
      name: 'project.read',
      description: 'Read project',
      args: { id: { type: 'integer', minimum: 1 } },
      effect: 'local',
      confirmation: 'none',
      execute,
    })
    const { client } = await connect(options([capability]))

    const result = await client.callTool({
      name: capability.name,
      arguments: { id: 2 },
    })
    expect(result.structuredContent).toMatchObject({
      status: 'completed',
      completedCount: 1,
    })
    expect(execute).toHaveBeenCalledWith({ id: 2 })

    const unknown = await client.callTool({ name: 'project.unknown', arguments: {} })
    expect(unknown.isError).toBe(true)
    expect(execute).toHaveBeenCalledOnce()
  })

  it('does not execute simultaneous calls while a runtime is busy', async () => {
    let release!: () => void
    const execution = new Promise<void>((resolve) => {
      release = resolve
    })
    const execute = vi.fn(async () => execution)
    const capability = defineCapability({
      name: 'project.slow',
      description: 'Slow action',
      args: { id: { type: 'string' } },
      effect: 'local',
      confirmation: 'none',
      execute,
    })
    const { client } = await connect(options([capability]))
    const first = client.callTool({ name: capability.name, arguments: { id: 'one' } })
    const second = await client.callTool({
      name: capability.name,
      arguments: { id: 'two' },
    })
    expect(second.isError).toBe(true)
    expect(execute).toHaveBeenCalledOnce()

    release()
    expect((await first).structuredContent).toMatchObject({ status: 'completed' })
  })

  it('keeps state independent per connection and supports legacy custom parsers', async () => {
    const execute = vi.fn()
    const capability: Capability<{ title: string }> = {
      name: 'project.legacy',
      description: 'Legacy capability',
      effect: 'local',
      confirmation: 'none',
      schema: {
        parse(input) {
          if (
            !input ||
            typeof input !== 'object' ||
            (input as { title?: unknown }).title !== 'allowed'
          ) {
            throw new Error('invalid title')
          }

          return { title: 'allowed' }
        },
      },
      execute,
    }
    const first = await connect(options([capability]))
    const second = await connect(options([capability]))

    expect((await first.client.listTools()).tools[0]?.inputSchema).toMatchObject({
      type: 'object',
    })
    expect(
      (
        await first.client.callTool({
          name: capability.name,
          arguments: { title: 'denied' },
        })
      ).structuredContent,
    ).toMatchObject({ status: 'failed' })
    expect(
      (
        await second.client.callTool({
          name: capability.name,
          arguments: { title: 'allowed' },
        })
      ).structuredContent,
    ).toMatchObject({ status: 'completed' })
    expect(execute).toHaveBeenCalledOnce()
  })

  it('rejects parameters that cannot be represented as MCP tool objects', () => {
    const unsupported: Capability<unknown> = {
      name: 'project.unsupported',
      description: 'Unsupported schema',
      parameters: { type: 'array' },
      schema: { parse: (value) => value },
      effect: 'local',
      execute: () => undefined,
    }

    expect(() => createMcpRuntime(options([unsupported]))).toThrow(
      'MCP tools require an object parameters schema',
    )
  })
})
