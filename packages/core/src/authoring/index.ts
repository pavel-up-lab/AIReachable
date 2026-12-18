import { CapabilityRuntime } from '../runtime/implementation.js'
import type { Capability, Planner, RuntimeOptions } from '../types/index.js'
import { defineArguments } from './arguments.js'
import type { ArgumentShape, ArgumentValues } from './arguments.js'

export { defineArguments } from './arguments.js'
export type { ArgumentField, ArgumentShape, ArgumentValues } from './arguments.js'

type Schema<T> = Capability<T>['schema']
type Options<T> = Pick<
  Capability<T>,
  | 'parameters'
  | 'available'
  | 'authorize'
  | 'confirmation'
  | 'resultSchema'
  | 'risk'
  | 'policy'
  | 'precondition'
  | 'preview'
>
type Arguments<T> = { schema: Schema<T>; parameters: unknown }
type InlineCapability<S extends ArgumentShape> = Omit<
  Capability<ArgumentValues<S>>,
  'schema' | 'parameters'
> & {
  args: S
}

/** Object form with inline argument fields; preserves checks and defaults. */
export function defineCapability<const S extends ArgumentShape>(
  capability: InlineCapability<S>,
): Capability<ArgumentValues<S>>
/** Existing object and positional forms remain supported. */
export function defineCapability<T>(capability: Capability<T>): Capability<T>
export function defineCapability<T>(
  name: string,
  description: string,
  schema: Schema<T> | Arguments<T>,
  effect: Capability<T>['effect'],
  execute: Capability<T>['execute'],
  options?: Options<T>,
): Capability<T>
export function defineCapability<T>(
  nameOrCapability: string | Capability<T> | InlineCapability<ArgumentShape>,
  description?: string,
  schema?: Schema<T> | Arguments<T>,
  effect?: Capability<T>['effect'],
  execute?: Capability<T>['execute'],
  options?: Options<T>,
): Capability<T> {
  if (typeof nameOrCapability !== 'string') {
    const hasInlineArguments = 'args' in nameOrCapability
    if (hasInlineArguments) {
      const { args, ...capability } = nameOrCapability

      return { ...capability, ...defineArguments(args) } as Capability<T>
    }

    return nameOrCapability
  }

  const isMissingRequiredField =
    description === undefined ||
    schema === undefined ||
    effect === undefined ||
    execute === undefined

  if (isMissingRequiredField) {
    const missing = [
      ['description', description],
      ['schema', schema],
      ['effect', effect],
      ['execute', execute],
    ].find(([, value]) => value === undefined)?.[0]

    throw new TypeError(`defineCapability: ${missing} is required`)
  }

  const argumentDefinition = 'schema' in schema ? schema : { schema }

  return {
    name: nameOrCapability,
    description,
    ...argumentDefinition,
    effect,
    execute,
    ...options,
  }
}

/**
 * Collect capabilities once; a runtime with a live context is created on build().
 * Every builder is independent, and build() delegates to the existing constructor.
 */
export function createCapabilityBuilder(planner: Planner) {
  const capabilities: Capability<unknown>[] = []

  function add<T>(capability: Capability<T>) {
    capabilities.push(capability as Capability<unknown>)

    return builder
  }

  const builder = {
    add,
    build(
      getContext: () => unknown,
      options?: Omit<RuntimeOptions, 'planner' | 'capabilities' | 'getContext'>,
    ): CapabilityRuntime {
      return new CapabilityRuntime({
        planner,
        capabilities: [...capabilities],
        getContext,
        ...options,
      })
    },
  }

  return builder
}
