import type { OpenAICompatibleProviderOptions } from '@capability-runtime/provider-openai-compatible'

/** App-owned configuration. Public Vite env vars are never a place for API keys. */
export function getModelConfig(env: Record<string, string | undefined> = import.meta.env): OpenAICompatibleProviderOptions {
  const rawTimeout = env.VITE_MODEL_TIMEOUT_MS
  const timeoutMs = rawTimeout === undefined ? undefined : Number(rawTimeout)
  if (timeoutMs !== undefined && (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0)) {
    throw new Error('VITE_MODEL_TIMEOUT_MS must be a positive integer')
  }
  return {
    baseUrl: env.VITE_MODEL_BASE_URL ?? '/api/llm/v1',
    model: env.VITE_MODEL_NAME ?? 'qwen3.8-flash-next-q2_0',
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  }
}
