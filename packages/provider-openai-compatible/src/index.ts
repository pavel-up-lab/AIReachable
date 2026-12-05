/** Stable package entrypoint; application code supplies endpoint and model. */
export { createOpenAICompatibleProvider } from './transport/implementation.js'
export type {
  OpenAICompatibleProviderOptions,
  OpenAICompatibleProvider,
  PlanRequest,
} from './config/index.js'
