/** Stable package entrypoint; internal modules are not public API. */
export { CapabilityRuntime } from './runtime/implementation.js'
export {
  defineCapability,
  defineArguments,
  createCapabilityBuilder,
} from './authoring/index.js'
export type { ArgumentField, ArgumentShape, ArgumentValues } from './authoring/index.js'
export { isPending, isFailure, progress, summarizePlan } from './status/index.js'
export type { PlanSummary } from './status/index.js'
export type {
  PlanRequest,
  RequestOptions,
  Planner,
  Capability,
  Step,
  CompletedStep,
  FailedStep,
  RuntimeStatus,
  RuntimeOptions,
  RuntimeEvent,
} from './types/index.js'
