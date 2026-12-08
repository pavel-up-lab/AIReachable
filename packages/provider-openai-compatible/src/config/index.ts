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
  includeDescription?: boolean
  signal?: AbortSignal
}

export interface OpenAICompatibleProvider {
  /** Returns untrusted parsed JSON; the core must validate every proposed step. */
  propose(request: PlanRequest): Promise<unknown>
}

const BYTES_PER_MEBIBYTE = 1024 * 1024
const ENDPOINT_DISALLOWED_CHARACTERS = /[?#\\\s\u0000-\u001f\u007f]/
const ABSOLUTE_HTTP_URL = /^https?:\/\//i
const HTTP_PROTOCOL = /^https?:$/
const LOCAL_ENDPOINT_ORIGIN = 'http://localhost'
const COMPLETIONS_PATH = '/chat/completions'

export const MAX_RESPONSE_BYTES = BYTES_PER_MEBIBYTE
export const MAX_REQUEST_BYTES = BYTES_PER_MEBIBYTE
export const DEFAULT_TIMEOUT_MS = 30_000

export function validateEndpoint(baseUrl: unknown): string {
  const invalid = () =>
    new TypeError('A valid baseUrl without credentials, query or fragment is required')

  const isInvalidBaseUrl =
    typeof baseUrl !== 'string' ||
    !baseUrl ||
    ENDPOINT_DISALLOWED_CHARACTERS.test(baseUrl)
  if (isInvalidBaseUrl) throw invalid()

  const isAbsoluteHttpUrl = ABSOLUTE_HTTP_URL.test(baseUrl)
  const isInvalidRelativeUrl =
    !isAbsoluteHttpUrl && (!baseUrl.startsWith('/') || baseUrl.startsWith('//'))
  if (isInvalidRelativeUrl) throw invalid()

  try {
    const url = new URL(baseUrl, LOCAL_ENDPOINT_ORIGIN)
    const isInvalidParsedUrl =
      (isAbsoluteHttpUrl && !HTTP_PROTOCOL.test(url.protocol)) ||
      (!isAbsoluteHttpUrl &&
        (url.origin !== LOCAL_ENDPOINT_ORIGIN || url.protocol !== 'http:')) ||
      url.username ||
      url.password ||
      !url.hostname

    if (isInvalidParsedUrl) throw invalid()

    const prefix = isAbsoluteHttpUrl ? `${url.origin}${url.pathname}` : url.pathname

    return `${prefix.replace(/\/+$/, '')}${COMPLETIONS_PATH}`
  } catch {
    throw invalid()
  }
}
