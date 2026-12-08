import type { RuntimeStatus } from '@aireachable/core'

type BrowserResult = {
  status: RuntimeStatus['status']
  completedCount: number
  unattemptedCount: number
  outcomeUnknown?: boolean
}

type BridgeCall = {
  type: 'call'
  id: string
  name: string
  args: unknown
}

type BridgeCancel = { type: 'cancel'; id: string }

function isCancel(value: unknown): value is BridgeCancel {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as { type?: unknown }).type === 'cancel' &&
    typeof (value as { id?: unknown }).id === 'string'
  )
}

function isCall(value: unknown): value is BridgeCall {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as { type?: unknown }).type === 'call' &&
    typeof (value as { id?: unknown }).id === 'string' &&
    typeof (value as { name?: unknown }).name === 'string'
  )
}

export function connectBrowserBridge(
  onCall: (name: string, args: unknown, signal: AbortSignal) => Promise<BrowserResult>,
  onCode: (code: string) => void,
  onDisconnect: () => void,
  tools: {
    name: string
    description: string
    parameters?: unknown
  }[],
  port = 3002,
) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/pair`)
  const calls = new Map<string, AbortController>()
  let active = true
  let paired = false

  socket.addEventListener('message', (event) => {
    let message: unknown
    try {
      message = JSON.parse(String(event.data)) as unknown
    } catch {
      socket.close()
      return
    }

    if (
      message &&
      typeof message === 'object' &&
      (message as { type?: unknown }).type === 'paired' &&
      typeof (message as { code?: unknown }).code === 'string' &&
      socket.readyState === WebSocket.OPEN &&
      !paired
    ) {
      paired = true
      const code = (message as { code: string }).code
      socket.send(JSON.stringify({ type: 'catalog', tools }))
      onCode(code)
      return
    }

    if (!active || !paired) return

    if (isCancel(message)) {
      calls.get(message.id)?.abort()
      return
    }

    if (!isCall(message) || calls.has(message.id) || calls.size) return

    const controller = new AbortController()
    calls.set(message.id, controller)
    void onCall(message.name, message.args, controller.signal)
      .then((status) => {
        if (active && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'result', id: message.id, status }))
        }
      })
      .catch(() => {
        if (active && socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              type: 'result',
              id: message.id,
              status: {
                status: 'invalid_plan',
                completedCount: 0,
                unattemptedCount: 0,
              },
            }),
          )
        }
      })
      .finally(() => {
        calls.delete(message.id)
      })
  })

  const disconnected = () => {
    for (const controller of calls.values()) controller.abort()
    if (active) {
      active = false
      onDisconnect()
    }
  }
  socket.addEventListener('close', disconnected)
  socket.addEventListener('error', disconnected)

  return () => {
    active = false
    for (const controller of calls.values()) controller.abort()
    socket.close()
  }
}
