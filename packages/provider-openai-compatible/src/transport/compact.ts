import type { PlanRequest } from '../config/index.js';

const MAX_STEPS = 16;
const MAX_BYTES = 64 * 1024;
const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);
const invalid = () => new Error('Planner endpoint returned invalid compact plan');

function isCompactStep(step: unknown): step is [number, unknown] {
  return Array.isArray(step) && step.length === 2 &&
    Reflect.ownKeys(step).length === 3 && own(step, '0') && own(step, '1');
}

function isPlainArgs(args: unknown): args is Record<string, unknown> {
  return args !== null && typeof args === 'object' && !Array.isArray(args) &&
    Object.getPrototypeOf(args) === Object.prototype;
}

/** Reconstruct the core's canonical shape using only the catalog sent in this request. */
export function expandCompactPlan(value: unknown, capabilities: PlanRequest['capabilities']): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype ||
      Reflect.ownKeys(value).length !== 1 || !own(value, 'steps')) throw invalid();
  const steps = (value as { steps: unknown }).steps;
  if (!Array.isArray(steps) || steps.length > MAX_STEPS) throw invalid();
  const expanded = steps.map((step) => {
    if (!isCompactStep(step)) throw invalid();
    const [index, args] = step;
    if (!Number.isSafeInteger(index) || index < 0 || index >= capabilities.length ||
        !own(capabilities, String(index)) || !capabilities[index] ||
        typeof capabilities[index].name !== 'string' || !isPlainArgs(args)) throw invalid();
    return { capability: capabilities[index].name, args };
  });
  let encoded: string;
  try {
    encoded = JSON.stringify({ steps: expanded });
  } catch {
    throw invalid();
  }
  if (new TextEncoder().encode(encoded).byteLength > MAX_BYTES) throw invalid();
  return { steps: expanded };
}
