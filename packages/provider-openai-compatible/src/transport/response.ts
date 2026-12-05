import { MAX_RESPONSE_BYTES } from '../config/index.js'

export class PlannerResponseTooLargeError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function completionContent(value: unknown): string {
  const choices = isRecord(value) ? value.choices : undefined
  const soleChoice =
    Array.isArray(choices) && choices.length === 1 ? choices[0] : undefined
  const message = isRecord(soleChoice) ? soleChoice.message : undefined
  if (
    !isRecord(soleChoice) ||
    soleChoice.finish_reason !== 'stop' ||
    !isRecord(message) ||
    message.role !== 'assistant' ||
    typeof message.content !== 'string' ||
    !message.content.trim()
  ) {
    throw new Error('Planner endpoint returned an incomplete completion')
  }
  return message.content
}

export async function readBounded(
  response: Response,
  signal: AbortSignal,
): Promise<Uint8Array> {
  if (!response.body?.getReader)
    throw new Error('Planner response has no readable body')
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
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > MAX_RESPONSE_BYTES) throw new PlannerResponseTooLargeError()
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
  let offset = 0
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
