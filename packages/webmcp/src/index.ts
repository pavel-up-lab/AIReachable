import { errorFromStatus } from '@aireachable/core'
import type { PlanRequest, RuntimeError, RuntimeStatus } from '@aireachable/core'

export const CONTEXT_TOOL_NAME = 'aireachable.describe'
export const SUBMIT_TOOL_NAME = 'aireachable.submit'

type ToolResult = {
  status: RuntimeStatus['status'] | 'unavailable'
  completedCount: number
  unattemptedCount: number
  /** True when a failed step may have run; inspect the application before retrying. */
  outcomeUnknown?: boolean
  error?: RuntimeError
}

type ToolDefinition = {
  name: string
  description: string
  inputSchema: object
  execute(input: unknown, options: { signal: AbortSignal }): Promise<unknown>
}

export type ModelContext = {
  registerTool(tool: ToolDefinition, options: { signal: AbortSignal }): Promise<void>
}

export type PlanHost = {
  /** Return current state and capability guidance for external planning. */
  describe(): {
    context: unknown
    capabilities: PlanRequest['capabilities']
  }
  /** Validates and executes a proposed plan via the application's runtime. */
  submit(
    proposal: unknown,
    signal: AbortSignal,
    expectedContext: unknown,
  ): Promise<RuntimeStatus>
}

const unavailable: ToolResult = {
  status: 'unavailable',
  completedCount: 0,
  unattemptedCount: 0,
}

/** Explicit registration; abort the returned controller to unregister both tools. */
export async function registerPlanTools(
  host: PlanHost,
  modelContext: ModelContext | undefined = typeof document === 'undefined'
    ? undefined
    : document.modelContext,
): Promise<AbortController | null> {
  if (!modelContext || typeof modelContext.registerTool !== 'function') return null

  const controller = new AbortController()

  try {
    await modelContext.registerTool(
      {
        name: CONTEXT_TOOL_NAME,
        description:
          'Read the current application context and available actions to author a plan. Re-read before submitting if the page changed.',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
        async execute(_input, options) {
          if (controller.signal.aborted || options.signal.aborted) return unavailable

          try {
            const description = host.describe()

            if (controller.signal.aborted || options.signal.aborted) {
              return unavailable
            }

            return description
          } catch {
            return unavailable
          }
        },
      },
      { signal: controller.signal },
    )

    await modelContext.registerTool(
      {
        name: SUBMIT_TOOL_NAME,
        description:
          'Submit an externally authored plan to the application. Required approvals remain in the application UI. A pending result is not approval; do not retry while pending.',
        inputSchema: {
          type: 'object',
          properties: {
            context: {
              type: 'object',
              description: 'Exact context returned by aireachable.describe.',
            },
            steps: {
              type: 'array',
              maxItems: 16,
              items: {
                type: 'object',
                properties: {
                  capability: { type: 'string' },
                  args: { type: 'object' },
                },
                required: ['capability', 'args'],
                additionalProperties: false,
              },
            },
            description: { type: 'string' },
          },
          required: ['context', 'steps'],
          additionalProperties: false,
        },
        async execute(input, options): Promise<ToolResult> {
          if (controller.signal.aborted || options.signal.aborted) return unavailable

          try {
            const submitted = input as {
              context?: unknown
              steps?: unknown
              description?: unknown
            }
            if (!submitted || !Object.hasOwn(submitted, 'context')) {
              return {
                status: 'invalid_plan',
                completedCount: 0,
                unattemptedCount: 0,
              }
            }

            const proposal = {
              steps: submitted.steps,
              ...(submitted.description === undefined
                ? {}
                : { description: submitted.description }),
            }
            const result = await host.submit(
              proposal,
              options.signal,
              submitted.context,
            )

            if (controller.signal.aborted || options.signal.aborted) return unavailable
            const error = errorFromStatus(result)

            return {
              status: result.status,
              completedCount: result.completed.length,
              unattemptedCount: result.unattempted.length,
              ...(result.status === 'failed' && result.failed.outcomeUnknown
                ? { outcomeUnknown: true }
                : {}),
              ...(error === undefined ? {} : { error }),
            }
          } catch {
            return unavailable
          }
        },
      },
      { signal: controller.signal },
    )
  } catch {
    controller.abort()
    return null
  }

  return controller
}

declare global {
  interface Document {
    modelContext?: ModelContext
  }
}
