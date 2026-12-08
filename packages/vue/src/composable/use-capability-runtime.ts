import { CapabilityRuntime, isPending } from '@aireachable/core'
import type {
  PlanRequest,
  RequestOptions,
  RuntimeOptions,
  RuntimeStatus,
} from '@aireachable/core'
import {
  computed,
  getCurrentScope,
  onScopeDispose,
  shallowReadonly,
  shallowRef,
} from 'vue'
import type { ComputedRef, ShallowRef } from 'vue'

/** Invalid action timing or use after the owning scope has been disposed. */
export class CapabilityRuntimeUsageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CapabilityRuntimeUsageError'
  }
}

export type CapabilityRuntimeComposable = {
  status: Readonly<ShallowRef<RuntimeStatus | null>>
  /** Current confirmation request; null unless status is pending. */
  pending: ComputedRef<Extract<RuntimeStatus, { status: 'pending' }> | null>
  busy: Readonly<ShallowRef<boolean>>
  error: Readonly<ShallowRef<Error | null>>
  /** Current safe context and action guidance for an external planner. */
  describe(): Pick<PlanRequest, 'capabilities' | 'context'>
  request(instruction: string, options?: RequestOptions): Promise<RuntimeStatus>
  /** Submit a plan authored outside this application without calling its planner. */
  submit(proposal: unknown, expectedContext?: unknown): Promise<RuntimeStatus>
  confirm(): Promise<RuntimeStatus>
  reject(): RuntimeStatus
  /** Aborts the active action; a pending confirmation must be rejected instead. */
  cancel(): void
}

type PendingStatus = Extract<RuntimeStatus, { status: 'pending' }>

function pendingStatus(status: RuntimeStatus | null): PendingStatus | null {
  return status && isPending(status) ? status : null
}

/**
 * One isolated runtime per invocation. getContext must create plain JSON-safe data,
 * not return a Vue reactive proxy (including nested reactive values).
 */
export function useCapabilityRuntime(
  options: RuntimeOptions,
): CapabilityRuntimeComposable {
  const runtime = new CapabilityRuntime(options)
  const status = shallowRef<RuntimeStatus | null>(null)
  const pending = computed(() => pendingStatus(status.value))
  const busy = shallowRef(false)
  const error = shallowRef<Error | null>(null)
  let disposed = false
  let activeController: AbortController | null = null

  const hasOwningScope = Boolean(getCurrentScope())

  if (hasOwningScope) {
    onScopeDispose(() => {
      disposed = true
      activeController?.abort()
      activeController = null
      busy.value = false
    })
  }

  function misuse(message: string): never {
    const usageError = new CapabilityRuntimeUsageError(message)
    if (!disposed) error.value = usageError

    throw usageError
  }

  function assertUsable(): void {
    const isDisposed = disposed
    if (isDisposed) misuse('capability runtime scope has been disposed')

    const isActionInProgress = busy.value
    if (isActionInProgress) misuse('capability runtime action already in progress')
  }

  function assertRequestable(): void {
    const hasPendingPlan = pendingStatus(status.value) !== null
    if (hasPendingPlan) misuse('resolve or reject the pending plan first')
  }

  function assertPending(message: string): void {
    const hasNoPendingPlan = pendingStatus(status.value) === null
    if (hasNoPendingPlan) misuse(message)
  }

  async function run(
    action: (signal: AbortSignal) => Promise<RuntimeStatus>,
  ): Promise<RuntimeStatus> {
    assertUsable()

    const actionController = new AbortController()
    activeController = actionController
    busy.value = true
    error.value = null

    try {
      const actionResult = await action(actionController.signal)
      if (!disposed) status.value = actionResult

      return actionResult
    } catch (cause) {
      if (!disposed)
        error.value = cause instanceof Error ? cause : new Error(String(cause))

      throw cause
    } finally {
      const isCurrentAction = activeController === actionController
      if (isCurrentAction) {
        activeController = null
        if (!disposed) busy.value = false
      }
    }
  }

  async function request(
    instruction: string,
    options?: RequestOptions,
  ): Promise<RuntimeStatus> {
    assertRequestable()

    return run((signal) =>
      options === undefined
        ? runtime.request(instruction, signal)
        : runtime.request(instruction, options, signal),
    )
  }

  async function confirm(): Promise<RuntimeStatus> {
    assertPending('no pending plan to confirm')

    return run((signal) => runtime.confirm(signal))
  }

  async function submit(
    proposal: unknown,
    expectedContext?: unknown,
  ): Promise<RuntimeStatus> {
    assertRequestable()

    return run((signal) => runtime.submit(proposal, signal, expectedContext))
  }

  function reject(): RuntimeStatus {
    assertUsable()
    assertPending('no pending plan to reject')

    error.value = null
    const rejectionResult = runtime.reject()
    status.value = rejectionResult

    return rejectionResult
  }

  function cancel(): void {
    if (disposed) misuse('capability runtime scope has been disposed')
    activeController?.abort()
  }

  function describe(): Pick<PlanRequest, 'capabilities' | 'context'> {
    if (disposed) misuse('capability runtime scope has been disposed')

    return runtime.describe()
  }

  return {
    status: shallowReadonly(status),
    pending,
    busy: shallowReadonly(busy),
    error: shallowReadonly(error),
    describe,
    request,
    submit,
    confirm,
    reject,
    cancel,
  }
}
