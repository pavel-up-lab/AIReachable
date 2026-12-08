import { describe, expect, it } from 'vitest'
import { CapabilityRuntime } from '@aireachable/core'
import type { Planner } from '@aireachable/core'
import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'
import { getModelConfig } from './model'
import { localModelProxyFetch } from './local-proxy'

describe('browser-entered model configuration', () => {
  it('uses the supplied endpoint and model without a code-level default', async () => {
    const config = getModelConfig('  http://127.0.0.1:8080/v1/  ', ' custom-planner ')
    expect(config).toMatchObject({
      baseUrl: 'http://127.0.0.1:8080/v1/',
      model: 'custom-planner',
    })
    expect(config.fetch).toBeTypeOf('function')
    const relayCalls: { url: string; body: string }[] = []
    const planner = createOpenAICompatibleProvider({
      ...config,
      fetch: localModelProxyFetch(config.baseUrl, async (url, init) => {
        relayCalls.push({ url: String(url), body: String(init?.body) })
        return new Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: 'stop',
                message: { role: 'assistant', content: '{"steps":[]}' },
              },
            ],
          }),
          { headers: { 'content-type': 'application/json' } },
        )
      }),
    })
    expect(
      await planner.propose({ instruction: 'noop', capabilities: [], context: {} }),
    ).toEqual({ steps: [] })
    expect(relayCalls[0]?.url).toBe('/__playground/model')
    expect(JSON.parse(relayCalls[0]!.body).model).toBe('custom-planner')
  })

  it('refuses empty, relative, credential-bearing and malformed endpoints', () => {
    for (const endpoint of [
      '',
      '/api/llm/v1',
      'javascript:alert(1)',
      'http://user:pass@localhost/v1',
      'http://localhost/v1?token=secret',
      'https://localhost/v1#fragment',
      'http://',
    ]) {
      expect(() => getModelConfig(endpoint, 'model')).toThrow()
    }
    expect(() => getModelConfig('https://localhost/v1', '')).toThrow()
    expect(() => getModelConfig('https://localhost/v1', ' \n ')).toThrow()
  })

  it('uses direct browser fetch for non-loopback endpoints', () => {
    expect(getModelConfig('https://models.example/v1', 'my-model')).toEqual({
      baseUrl: 'https://models.example/v1',
      model: 'my-model',
    })
  })

  it('accepts another planner through the library interface', async () => {
    const planner: Planner = {
      async propose({ instruction }) {
        return {
          steps:
            instruction === 'ignore'
              ? []
              : [{ capability: 'example.action', args: {} }],
        }
      },
    }
    const runtime = new CapabilityRuntime({
      planner,
      capabilities: [],
      getContext: () => ({}),
    })
    expect(await runtime.request('ignore')).toMatchObject({ status: 'no_changes' })
  })
})
