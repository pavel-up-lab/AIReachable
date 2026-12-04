import { createOpenAICompatibleProvider } from '@capability-runtime/provider-openai-compatible'
import type { RuntimeOptions } from '@capability-runtime/core'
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
