/** Dev-only relay path. The target is supplied per request, never configured in Vite. */
export const LOCAL_MODEL_PROXY_PATH = '/__playground/model'

export function isLocalModelEndpoint(baseUrl: string): boolean {
  try {
    if (!/^http:\/\/127\.0\.0\.1(?::\d+)?(?:\/|$)/.test(baseUrl)) return false
    if (/[?#\\\s\u0000-\u001f\u007f]/.test(baseUrl)) return false
    const url = new URL(baseUrl)
    return (
      url.protocol === 'http:' &&
      url.hostname === '127.0.0.1' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
  } catch {
    return false
  }
}

export function localModelProxyFetch(
  baseUrl: string,
  fetcher: typeof fetch = globalThis.fetch,
  origin: string = typeof location === 'undefined' ? '' : location.origin,
): typeof fetch {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    if (input !== endpoint) throw new TypeError('Unexpected model request')
    const headers = new Headers(init?.headers)
    headers.set('X-Model-Endpoint', baseUrl)
    headers.set('X-Playground-Origin', origin)
    return fetcher(LOCAL_MODEL_PROXY_PATH, {
      ...init,
      headers,
    })
  }) as typeof fetch
}
