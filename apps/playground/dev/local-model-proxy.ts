import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

const MODEL_PROXY_ROUTE = '/__playground/model'
const MAX_PROXY_BYTES = 1024 * 1024
const MODEL_TIMEOUT_MS = 30_000
const LOOPBACK_ENDPOINT_PATTERN = /^http:\/\/127\.0\.0\.1(?::\d+)?(?:\/|$)/
const DISALLOWED_ENDPOINT_CHARACTERS = /[?#\\\s\u0000-\u001f\u007f]/
const LOOPBACK_HOST_PATTERN = /^127\.0\.0\.1:\d+$/

export function localModelTarget(raw: string | undefined): URL {
  if (
    !raw ||
    !LOOPBACK_ENDPOINT_PATTERN.test(raw) ||
    DISALLOWED_ENDPOINT_CHARACTERS.test(raw)
  ) {
    throw new TypeError('Invalid model endpoint')
  }

  const target = new URL(raw)
  if (
    target.protocol !== 'http:' ||
    target.hostname !== '127.0.0.1' ||
    target.username ||
    target.password ||
    target.search ||
    target.hash
  ) {
    throw new TypeError('Only loopback HTTP model endpoints are allowed')
  }

  target.pathname = `${target.pathname.replace(/\/+$/, '')}/chat/completions`
  return target
}

function fail(res: ServerResponse, status: number): void {
  if (res.headersSent) {
    res.end()
    return
  }

  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end('Model proxy request failed')
}

async function relay(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const expectedOrigin = `http://${req.headers.host}`
  if (
    req.method !== 'POST' ||
    req.url !== MODEL_PROXY_ROUTE ||
    !LOOPBACK_HOST_PATTERN.test(req.headers.host ?? '') ||
    req.headers['x-playground-origin'] !== expectedOrigin ||
    (req.headers.origin !== undefined && req.headers.origin !== expectedOrigin)
  ) {
    fail(res, 403)
    return
  }

  let target: URL
  try {
    const header = req.headers['x-model-endpoint']
    if (typeof header !== 'string') throw new TypeError('Missing endpoint')
    target = localModelTarget(header)
  } catch {
    fail(res, 400)
    return
  }

  if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
    fail(res, 415)
    return
  }

  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += data.length

    if (size > MAX_PROXY_BYTES) {
      fail(res, 413)
      return
    }
    chunks.push(data)
  }

  try {
    // Let fetch re-resolve the loopback host; the allowlist prohibits arbitrary DNS names.
    const response = await fetch(target, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: Buffer.concat(chunks),
      signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    })
    if (Number(response.headers.get('content-length')) > MAX_PROXY_BYTES) {
      fail(res, 502)
      return
    }

    const body = await response.arrayBuffer()
    if (body.byteLength > MAX_PROXY_BYTES) {
      fail(res, 502)
      return
    }

    res.writeHead(response.status, {
      'content-type': response.headers.get('content-type') ?? 'text/plain',
      'cache-control': 'no-store',
    })
    res.end(Buffer.from(body))
  } catch {
    fail(res, 502)
  }
}

/** Not included in the production bundle; never proxy arbitrary hosts. */
export function localModelProxy(): Plugin {
  return {
    name: 'playground-local-model-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== MODEL_PROXY_ROUTE) {
          next()
          return
        }
        void relay(req, res).catch(() => fail(res, 502))
      })
    },
  }
}
