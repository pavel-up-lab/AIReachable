import { MAX_RESPONSE_BYTES } from '../config/index.js'

export class PlannerResponseTooLargeError extends Error {}

const EXPECTED_CHOICE_COUNT = 1
const FIRST_CHOICE_INDEX = 0
const FIRST_RESPONSE_BYTE = 0

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function completionContent(value: unknown): string {
  const choices = isRecord(value) ? value.choices : undefined
  const soleChoice =
    Array.isArray(choices) && choices.length === EXPECTED_CHOICE_COUNT
      ? choices[FIRST_CHOICE_INDEX]
      : undefined

  const message = isRecord(soleChoice) ? soleChoice.message : undefined
  const isIncompleteCompletion =
    !isRecord(soleChoice) ||
    soleChoice.finish_reason !== 'stop' ||
    !isRecord(message) ||
    message.role !== 'assistant' ||
    typeof message.content !== 'string' ||
    !message.content.trim()

  if (isIncompleteCompletion) {
    throw new Error('Planner endpoint returned an incomplete completion')
  }

  // The named check above verifies this field before it reaches the caller.
  return (message as { content: string }).content
}

export async function readBounded(
  response: Response,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const hasNoReadableBody = !response.body?.getReader
  if (hasNoReadableBody) throw new Error('Planner response has no readable body')

  const reader = response.body.getReader()
  const cancelReader = () => {
    void reader.cancel().catch(() => {})
  }

  if (signal.aborted) cancelReader()
  else signal.addEventListener('abort', cancelReader, { once: true })

  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      const hasReachedEndOfResponse = done
      if (hasReachedEndOfResponse) break

      totalBytes += value.byteLength
      const exceedsResponseLimit = totalBytes > MAX_RESPONSE_BYTES
      if (exceedsResponseLimit) throw new PlannerResponseTooLargeError()

      chunks.push(value)
    }
  } catch (error) {
    cancelReader()
    throw error
  } finally {
    signal.removeEventListener('abort', cancelReader)
    reader.releaseLock()
  }

  const responseBytes = new Uint8Array(totalBytes)
  let offset = FIRST_RESPONSE_BYTE

  for (const chunk of chunks) {
    responseBytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  return responseBytes
}

export function parseCompletion(bytes: Uint8Array): unknown {
  let completion: unknown
  try {
    completion = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error('Planner endpoint returned invalid JSON')
  }

  const content = completionContent(completion)

  try {
    return JSON.parse(content)
  } catch {
    throw new Error('Planner endpoint returned invalid proposal JSON')
  }
}
