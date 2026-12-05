import type { PlanRequest } from '../config/index.js';

const MAX_STEPS = 16;
const MAX_BYTES = 64 * 1024;
const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);

/** Reconstruct the core's canonical shape using only the catalog sent in this request. */
export function expandCompactPlan(value: unknown, capabilities: PlanRequest['capabilities']): unknown {
  const invalid = () => new Error('Planner endpoint returned invalid compact plan');
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype ||
      Reflect.ownKeys(value).length !== 1 || !own(value, 'steps')) throw invalid();
  const steps = (value as { steps: unknown }).steps;
  if (!Array.isArray(steps) || steps.length > MAX_STEPS) throw invalid();
  const expanded = steps.map((step) => {
    if (!Array.isArray(step) || step.length !== 2 ||
        Reflect.ownKeys(step).length !== 3 || !own(step, '0') || !own(step, '1')) throw invalid();
    const [index, args] = step;
    if (!Number.isSafeInteger(index) || index < 0 || index >= capabilities.length ||
        !own(capabilities, String(index)) || !capabilities[index] ||
        typeof capabilities[index].name !== 'string' ||
        !args || typeof args !== 'object' || Array.isArray(args) ||
        Object.getPrototypeOf(args) !== Object.prototype) throw invalid();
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
