import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { WebSocket } from 'ws'
import { createPlaygroundBridge } from '../dist/bridge.js'

const catalog = {
  type: 'catalog',
  tools: [
    {
      name: 'project.navigate',
      description: 'Navigate through Core.',
      parameters: {
        type: 'object',
        properties: { projectId: { type: 'string', minLength: 1 } },
        required: ['projectId'],
        additionalProperties: false,
      },
    },
    {
      name: 'project.delete',
      description: 'Requires host approval.',
      parameters: {
        type: 'object',
        properties: { projectId: { type: 'string', minLength: 1 } },
        required: ['projectId'],
        additionalProperties: false,
      },
    },
  ],
}

function nextMessage(socket) {
  return new Promise((resolve, reject) => {
    const onMessage = (data) => {
      socket.off('close', onClose)
      resolve(JSON.parse(data.toString()))
    }
    const onClose = () => {
      socket.off('message', onMessage)
      reject(new Error('Tab closed before receiving a message'))
    }

    socket.once('message', onMessage)
    socket.once('close', onClose)
  })
}

test('OpenCode stdio proxy pairs once and forwards browser tools and cancellation', async () => {
  const bridge = createPlaygroundBridge(0)
  await new Promise((resolve) => bridge.server.listen(0, '127.0.0.1', resolve))
  const address = bridge.server.address()
  assert(address && typeof address !== 'string')
  const workdir = await mkdtemp(join(tmpdir(), 'playground-opencode-'))
  const codePath = join(workdir, 'pair-code')
  const socket = new WebSocket(`ws://127.0.0.1:${address.port}/pair`, {
    origin: 'http://127.0.0.1:5173',
  })
  const pairedMessage = nextMessage(socket)
  const client = new Client({ name: 'opencode-proxy-test', version: '0.1.0' })
  try {
    await once(socket, 'open')
    const { code } = await pairedMessage
    socket.send(JSON.stringify(catalog))
    await writeFile(codePath, `${code}\n`, { mode: 0o600 })

    const clientTransport = new StdioClientTransport({
      command: globalThis.process.execPath,
      args: ['dist/opencode.js'],
      cwd: new URL('../', import.meta.url).pathname,
      env: {
        ...globalThis.process.env,
        PLAYGROUND_PAIR_CODE_FILE: codePath,
        PLAYGROUND_BRIDGE_PORT: String(address.port),
      },
    })
    await client.connect(clientTransport)
    await assert.rejects(readFile(codePath, 'utf8'), { code: 'ENOENT' })
    assert.deepEqual(
      (await client.listTools()).tools.map(({ name }) => name),
      ['project.navigate', 'project.delete'],
    )

    const pendingRequest = client.callTool({
      name: 'project.delete',
      arguments: { projectId: 'atlas' },
    })
    const pendingCall = await nextMessage(socket)
    assert.equal(pendingCall.name, 'project.delete')
    socket.send(
      JSON.stringify({
        type: 'result',
        id: pendingCall.id,
        status: { status: 'pending', completedCount: 0, unattemptedCount: 0 },
      }),
    )
    assert.equal((await pendingRequest).structuredContent.status, 'pending')

    const controller = new AbortController()
    const cancelledRequest = client.callTool(
      { name: 'project.navigate', arguments: { projectId: 'atlas' } },
      { signal: controller.signal },
    )
    const cancelledCall = await nextMessage(socket)
    controller.abort()
    await assert.rejects(cancelledRequest)
    assert.deepEqual(await nextMessage(socket), {
      type: 'cancel',
      id: cancelledCall.id,
    })
  } finally {
    await client.close()
    socket.terminate()
    await bridge.close()
    await rm(workdir, { recursive: true, force: true })
  }
})

test('OpenCode proxy refuses a pairing file readable by other users', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'playground-opencode-'))
  const codePath = join(directory, 'pair-code')
  const client = new Client({ name: 'opencode-proxy-test', version: '0.1.0' })
  const transport = new StdioClientTransport({
    command: globalThis.process.execPath,
    args: ['dist/opencode.js'],
    cwd: new URL('../', import.meta.url).pathname,
    env: { ...globalThis.process.env, PLAYGROUND_PAIR_CODE_FILE: codePath },
  })

  try {
    await writeFile(codePath, 'a'.repeat(32), { mode: 0o644 })
    await assert.rejects(client.connect(transport))
    assert.equal(await readFile(codePath, 'utf8'), 'a'.repeat(32))
  } finally {
    await client.close()
    await rm(directory, { recursive: true, force: true })
  }
})
