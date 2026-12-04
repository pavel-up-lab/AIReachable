import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'
import type { RuntimeOptions } from '@aireachable/core'
import { getModelConfig } from '../config/model'
import { getDemoContext } from '../../entities/project'

// Application integration boundary: model transport and registered host functions
// are assembled here. The packages never import this application or its UI.
export function createPlaygroundOptions(capabilities: RuntimeOptions['capabilities']): RuntimeOptions {
  return {
    planner: createOpenAICompatibleProvider(getModelConfig()),
    capabilities,
    getContext: getDemoContext,
  }
}
