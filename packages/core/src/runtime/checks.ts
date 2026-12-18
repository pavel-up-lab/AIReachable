import type {
  Capability,
  ContextEnvelope,
  FailedStep,
  Principal,
} from '../types/index.js'
import { safeData, snapshot } from '../validation/safe-data.js'

type CheckResult =
  | { context: string; reason?: never }
  | { context?: never; reason: FailedStep['reason'] }

/**
 * Keep host-supplied checks behind one boundary. Each callback receives its own
 * inert copy so a check cannot mutate the arguments eventually passed to execute.
 */
export async function checkStep(
  capability: Capability<unknown>,
  argumentsToCheck: unknown,
  getContext: () => unknown,
  onCheck: () => void,
  contextEnvelope?: ContextEnvelope,
  principal?: Principal,
): Promise<CheckResult> {
  try {
    onCheck()

    const contextBeforeChecks = snapshot(getContext())
    const isUnavailable =
      capability.available &&
      (await capability.available(safeData(argumentsToCheck))) !== true

    if (isUnavailable) {
      return { reason: 'unavailable' }
    }

    const isUnauthorized =
      capability.authorize &&
      (await capability.authorize(safeData(argumentsToCheck))) !== true

    if (isUnauthorized) {
      return { reason: 'denied' }
    }

    const requiredPermissions = capability.policy?.permissions ?? []
    const grantedPermissions = new Set(principal?.permissions ?? [])
    const lacksPermission = requiredPermissions.some(
      (permission) => !grantedPermissions.has(permission),
    )

    if (lacksPermission) return { reason: 'denied' }

    if (capability.precondition) {
      if (!contextEnvelope || !principal) return { reason: 'denied' }

      const preconditionHolds =
        (await capability.precondition(
          safeData(argumentsToCheck),
          safeData(contextEnvelope) as ContextEnvelope,
          safeData(principal) as Principal,
        )) === true

      if (!preconditionHolds) return { reason: 'conflict' }
    }

    const contextChangedDuringChecks = snapshot(getContext()) !== contextBeforeChecks
    if (contextChangedDuringChecks) return { reason: 'stale' }

    return { context: contextBeforeChecks }
  } catch {
    return { reason: 'check_error' }
  }
}
