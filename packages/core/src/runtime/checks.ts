import type { Capability, FailedStep } from '../types/index.js'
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

    const contextChangedDuringChecks = snapshot(getContext()) !== contextBeforeChecks
    if (contextChangedDuringChecks) return { reason: 'stale' }

    return { context: contextBeforeChecks }
  } catch {
    return { reason: 'check_error' }
  }
}
