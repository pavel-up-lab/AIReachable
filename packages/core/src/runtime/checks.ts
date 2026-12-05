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
  args: unknown,
  getContext: () => unknown,
  onCheck: () => void,
): Promise<CheckResult> {
  try {
    onCheck()
    const context = snapshot(getContext())
    if (capability.available && await capability.available(safeData(args)) !== true) {
      return { reason: 'unavailable' }
    }
    if (capability.authorize && await capability.authorize(safeData(args)) !== true) {
      return { reason: 'denied' }
    }
    if (snapshot(getContext()) !== context) return { reason: 'stale' }
    return { context }
  } catch {
    return { reason: 'check_error' }
  }
}
