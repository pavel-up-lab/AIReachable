import type { OpenAICompatibleProviderOptions } from '@aireachable/provider-openai-compatible'
import { isLocalModelEndpoint, localModelProxyFetch } from './local-proxy'

/** Only explicit, browser-entered routing metadata. No hardcoded endpoint or credentials. */
export function getModelConfig(
  baseUrl: string,
  model: string,
): OpenAICompatibleProviderOptions {
  const endpoint = baseUrl.trim()
  const name = model.trim()
  if (!/^https?:\/\//i.test(endpoint))
    throw new Error('An absolute HTTP(S) endpoint is required')
  const url = new URL(endpoint)
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Credentials, query and fragment are not allowed in the endpoint')
  }
  if (!name) throw new Error('A model name is required')
  return {
    baseUrl: endpoint,
    model: name,
    ...(import.meta.env.DEV && isLocalModelEndpoint(endpoint)
      ? { fetch: localModelProxyFetch(endpoint) }
      : {}),
  }
}
