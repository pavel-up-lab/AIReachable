/** Stable package entrypoint; internal modules are not public API. */
export { CapabilityRuntime } from './runtime/implementation.js'
export {
  defineCapability,
  defineArguments,
  createCapabilityBuilder,
} from './authoring/index.js'
export type { ArgumentField, ArgumentShape, ArgumentValues } from './authoring/index.js'
export { isPending, isFailure, progress, summarizePlan } from './status/index.js'
export { errorFromStatus } from './runtime/errors.js'
export { resolveEntity } from './runtime/entity-resolver.js'
export type { EntityResolution } from './runtime/entity-resolver.js'
export { exportInputSchema, exportOutputSchema } from './validation/schema.js'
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
  RuntimeSchema,
  StandardSchemaV1,
  Principal,
  ContextEnvelope,
  CapabilityEffect,
  RiskLevel,
  ExecutionPolicy,
  RuntimeError,
  RuntimeErrorCode,
} from './types/index.js'
