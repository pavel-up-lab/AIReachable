import type {
  FailedStep,
  RuntimeError,
  RuntimeErrorCode,
  RuntimeStatus,
} from '../types/index.js'

const publicMessages: Record<RuntimeErrorCode, string> = {
  INVALID_ARGUMENT: 'Capability arguments are invalid',
  INVALID_RESULT: 'Capability returned an invalid result',
  CAPABILITY_NOT_FOUND: 'Capability was not found',
  DENIED: 'Capability execution was denied',
  STALE_CONTEXT: 'Application context is stale',
  CONFLICT: 'Capability precondition no longer holds',
  INTERACTION_REQUIRED: 'Trusted user interaction is required',
  CONFIRMATION_EXPIRED: 'Confirmation has expired',
  INVALID_CONFIRMATION: 'Confirmation is invalid',
  RATE_LIMITED: 'Request was rate limited',
  TIMEOUT: 'Request timed out',
  CANCELLED: 'Request was cancelled',
  OUTCOME_UNKNOWN: 'Execution outcome is unknown',
  INTERNAL_ERROR: 'Runtime could not complete the request',
}

export function traceId(): string {
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function runtimeError(
  code: RuntimeErrorCode,
  outcome: RuntimeError['outcome'] = 'not_started',
  retryable = false,
): RuntimeError {
  return { code, message: publicMessages[code], retryable, outcome, traceId: traceId() }
}

export function errorForReason(reason: FailedStep['reason']): RuntimeError {
  switch (reason) {
    case 'invalid_args':
      return runtimeError('INVALID_ARGUMENT')
    case 'denied':
      return runtimeError('DENIED')
    case 'stale':
      return runtimeError('STALE_CONTEXT', 'not_started', true)
    case 'conflict':
    case 'unavailable':
      return runtimeError('CONFLICT', 'not_started', true)
    case 'cancelled':
      return runtimeError('CANCELLED', 'not_started', true)
    case 'confirmation_expired':
      return runtimeError('CONFIRMATION_EXPIRED')
    case 'invalid_confirmation':
      return runtimeError('INVALID_CONFIRMATION')
    case 'invalid_result':
      return runtimeError('INVALID_RESULT', 'unknown')
    case 'execution_error':
      return runtimeError('OUTCOME_UNKNOWN', 'unknown')
    default:
      return runtimeError('INTERNAL_ERROR')
  }
}

export function errorFromStatus(status: RuntimeStatus): RuntimeError | undefined {
  if (status.status === 'failed') {
    return status.failed.error ?? errorForReason(status.failed.reason)
  }
  if ('error' in status && status.error) return status.error
  if (status.status === 'pending') return runtimeError('INTERACTION_REQUIRED')
  if (status.status === 'cancelled')
    return runtimeError('CANCELLED', 'not_started', true)
  if (status.status === 'stale_planning' || status.status === 'context_error') {
    return runtimeError('STALE_CONTEXT', 'not_started', true)
  }
  if (status.status === 'invalid_plan') return runtimeError('INVALID_ARGUMENT')
  if (status.status === 'planner_error') return runtimeError('INTERNAL_ERROR')

  return undefined
}
