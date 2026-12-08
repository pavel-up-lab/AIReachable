import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'
import type { OpenAICompatibleProviderOptions } from '@aireachable/provider-openai-compatible'
import type { RuntimeOptions } from '@aireachable/core'
import { getDemoContext } from '../../entities/project'
import { capabilities } from '../../features/project-actions'

// Application integration boundary: model transport and registered host functions
// are assembled here. The packages never import this application or its UI.
export function createPlaygroundOptions(
  capabilities: RuntimeOptions['capabilities'],
  config: OpenAICompatibleProviderOptions,
): RuntimeOptions {
  return {
    planner: createOpenAICompatibleProvider(config),
    capabilities,
    getContext: getDemoContext,
  }
}

/** External plans never invoke the application's model endpoint. */
export const externalPlanOptions: RuntimeOptions = {
  planner: {
    propose: async () => {
      throw new Error('external plans do not use the local planner')
    },
  },
  capabilities,
  getContext: getDemoContext,
}
