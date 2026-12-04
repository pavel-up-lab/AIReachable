import { MAX_RESPONSE_BYTES } from '../config/index.js'

export class PlannerResponseTooLargeError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function readBounded(response: Response, signal: AbortSignal): Promise<Uint8Array> {
  if (!response.body?.getReader) throw new Error("Planner response has no readable body");
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  if (signal.aborted) cancel();
  else signal.addEventListener("abort", cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) throw new PlannerResponseTooLargeError();
      chunks.push(value);
    }
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export function parseCompletion(bytes: Uint8Array): unknown {
  let completion: unknown;
  try {
    completion = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("Planner endpoint returned invalid JSON");
  }
  const choices = isRecord(completion) ? completion.choices : undefined;
  if (!Array.isArray(choices) || choices.length !== 1 ||
      !isRecord(choices[0]) || choices[0].finish_reason !== "stop" ||
      !isRecord(choices[0].message) ||
      choices[0].message.role !== "assistant" ||
      typeof choices[0].message.content !== "string" ||
      !choices[0].message.content.trim()) {
    throw new Error("Planner endpoint returned an incomplete completion");
  }
  try {
    return JSON.parse(choices[0].message.content);
  } catch {
    throw new Error("Planner endpoint returned invalid proposal JSON");
  }
}
