import { createPlaygroundBridge } from './bridge.js'

const port = Number(process.env.PLAYGROUND_BRIDGE_PORT ?? 3002)
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
  throw new Error('Invalid PLAYGROUND_BRIDGE_PORT')
}

const bridge = createPlaygroundBridge(port)
bridge.server.listen(port, '127.0.0.1', () => {
  process.stderr.write(`Playground browser bridge at http://127.0.0.1:${port}/mcp\n`)
})

process.on('SIGINT', () => {
  void bridge.close()
})
