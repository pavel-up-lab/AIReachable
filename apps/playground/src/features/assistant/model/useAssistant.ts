import type { RuntimeOptions } from '@aireachable/core'
import { useCapabilityRuntime } from '@aireachable/vue'

/** Feature API: pages never need to know how the model provider is configured. */
export function useAssistant(options: RuntimeOptions) {
  return useCapabilityRuntime(options)
}
