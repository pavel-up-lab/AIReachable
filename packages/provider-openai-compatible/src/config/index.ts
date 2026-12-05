export interface OpenAICompatibleProviderOptions {
  /** Full API prefix, e.g. /api/openai/v1 through an application-owned proxy. */
  baseUrl: string
  model: string
  fetch?: typeof globalThis.fetch
  timeoutMs?: number
  /** Opt-in indexed action names on the model wire; args remain JSON objects. */
  protocol?: 'standard' | 'compact'
}

export interface PlanRequest {
  instruction: string
  capabilities: Array<{
    name: string
    description: string
    parameters?: unknown
  }>
  context: unknown
  signal?: AbortSignal
}

export interface OpenAICompatibleProvider {
  /** Returns untrusted parsed JSON; the core must validate every proposed step. */
  propose(request: PlanRequest): Promise<unknown>
}

export const MAX_RESPONSE_BYTES = 1024 * 1024
export const MAX_REQUEST_BYTES = 1024 * 1024
export const DEFAULT_TIMEOUT_MS = 30_000

export function validateEndpoint(baseUrl: unknown): string {
  const invalid = () =>
    new TypeError('A valid baseUrl without credentials, query or fragment is required')
  if (
    typeof baseUrl !== 'string' ||
    !baseUrl ||
    /[?#\\\s\u0000-\u001f\u007f]/.test(baseUrl)
  )
    throw invalid()
  const absolute = /^https?:\/\//i.test(baseUrl)
  if (!absolute && (!baseUrl.startsWith('/') || baseUrl.startsWith('//')))
    throw invalid()
  try {
    const url = new URL(baseUrl, 'http://localhost')
    if (
      (absolute && !/^https?:$/.test(url.protocol)) ||
      (!absolute && (url.origin !== 'http://localhost' || url.protocol !== 'http:')) ||
      url.username ||
      url.password ||
      !url.hostname
    )
      throw invalid()
    const prefix = absolute ? `${url.origin}${url.pathname}` : url.pathname
    return `${prefix.replace(/\/+$/, '')}/chat/completions`
  } catch {
    throw invalid()
  }
}
