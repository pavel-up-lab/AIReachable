import { createOpenAICompatibleProvider } from '@capability-runtime/provider-openai-compatible'
import type { RuntimeOptions } from '@capability-runtime/core'
import { capabilities, getDemoContext } from './demo'

// Application integration boundary: model transport and registered host functions
// are assembled here. The packages never import this application or its UI.
export function createPlaygroundOptions(): RuntimeOptions {
  return {
    planner: createOpenAICompatibleProvider({
      baseUrl: '/api/llm/v1', model: 'qwen3.8-flash-next-q2_0',
    }),
    capabilities,
    getContext: getDemoContext,
  }
}
