import type { RuntimeOptions } from '@capability-runtime/core'
import { useCapabilityRuntime } from '@capability-runtime/vue'

/** Feature API: pages never need to know how the model provider is configured. */
export function useAssistant(options: RuntimeOptions) {
  return useCapabilityRuntime(options)
}
