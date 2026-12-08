import { describe, expect, it, vi } from 'vitest'
import {
  isLocalModelEndpoint,
  localModelProxyFetch,
  LOCAL_MODEL_PROXY_PATH,
} from './local-proxy'
import { localModelTarget } from '../../../dev/local-model-proxy'

describe('dev-only local model proxy', () => {
  it('only routes explicit 127.0.0.1 HTTP endpoints', () => {
    expect(isLocalModelEndpoint('http://127.0.0.1:8080/v1')).toBe(true)
    expect(localModelTarget('http://127.0.0.1:8080/v1/').href).toBe(
      'http://127.0.0.1:8080/v1/chat/completions',
    )
    for (const endpoint of [
      'http://localhost:8080/v1',
      'http://127.1:8080/v1',
      'https://127.0.0.1:8080/v1',
      'http://192.168.1.1:8080/v1',
      'http://user:pass@127.0.0.1:8080/v1',
      'http://127.0.0.1:8080/v1?token=secret',
      'http://127.0.0.1:8080/v1#fragment',
    ]) {
      expect(isLocalModelEndpoint(endpoint)).toBe(false)
      expect(() => localModelTarget(endpoint)).toThrow()
    }
  })

  it('relays only the configured request and does not forward credentials', async () => {
    const fetcher = vi.fn(async () => new Response('{}')) as unknown as typeof fetch
    const relay = localModelProxyFetch(
      'http://127.0.0.1:8080/v1',
      fetcher,
      'http://127.0.0.1:5173',
    )
    await relay('http://127.0.0.1:8080/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(fetcher).toHaveBeenCalledWith(
      LOCAL_MODEL_PROXY_PATH,
      expect.objectContaining({
        method: 'POST',
        body: '{}',
      }),
    )
    const headers = new Headers(vi.mocked(fetcher).mock.calls[0]?.[1]?.headers)
    expect(headers.get('content-type')).toBe('application/json')
    expect(headers.get('X-Model-Endpoint')).toBe('http://127.0.0.1:8080/v1')
    expect(headers.get('X-Playground-Origin')).toBe('http://127.0.0.1:5173')
    expect(() => relay('http://other-host/v1/chat/completions')).toThrow()
  })
})
