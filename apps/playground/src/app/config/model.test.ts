import { describe, expect, it } from 'vitest'
import { CapabilityRuntime } from '@capability-runtime/core'
import type { Planner } from '@capability-runtime/core'
import { createOpenAICompatibleProvider } from '@capability-runtime/provider-openai-compatible'
import { getModelConfig } from './model'

describe('application-owned model configuration', () => {
  it('uses the local playground defaults only when not configured', () => {
    expect(getModelConfig({})).toEqual({
      baseUrl: '/api/llm/v1', model: 'qwen3.8-flash-next-q2_0',
    })
  })

  it('accepts a different endpoint and model without changing library code', async () => {
    const config = getModelConfig({
      VITE_MODEL_BASE_URL: '/other-model/v1',
      VITE_MODEL_NAME: 'custom-planner',
      VITE_MODEL_TIMEOUT_MS: '1500',
    })
    expect(config).toEqual({ baseUrl: '/other-model/v1', model: 'custom-planner', timeoutMs: 1500 })
    const calls: { url: string; body: string }[] = []
    const planner = createOpenAICompatibleProvider({
      ...config,
      fetch: async (url, init) => {
        calls.push({ url: String(url), body: String(init?.body) })
        return new Response(JSON.stringify({
          choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '{"steps":[]}' } }],
        }), { headers: { 'content-type': 'application/json' } })
      },
    })
    expect(await planner.propose({ instruction: 'noop', capabilities: [], context: {} })).toEqual({ steps: [] })
    expect(calls[0]?.url).toBe('/other-model/v1/chat/completions')
    expect(JSON.parse(calls[0]!.body).model).toBe('custom-planner')
  })

  it('rejects invalid timeout settings before making a request', () => {
    expect(() => getModelConfig({ VITE_MODEL_TIMEOUT_MS: 'not-a-number' })).toThrow()
    expect(() => getModelConfig({ VITE_MODEL_TIMEOUT_MS: '0' })).toThrow()
  })

  it('can provide an entirely different planner through the library interface', async () => {
    const planner: Planner = {
      async propose({ instruction }) {
        return { steps: instruction === 'ignore' ? [] : [{ capability: 'example.action', args: {} }] }
      },
    }
    const runtime = new CapabilityRuntime({
      planner, capabilities: [], getContext: () => ({}),
    })
    expect(await runtime.request('ignore')).toMatchObject({ status: 'no_changes' })
  })
})
