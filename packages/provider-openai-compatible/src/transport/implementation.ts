import { DEFAULT_TIMEOUT_MS, validateEndpoint } from '../config/index.js';
import type {
  OpenAICompatibleProviderOptions, OpenAICompatibleProvider, PlanRequest,
} from '../config/index.js';
import { buildRequestBody } from './request.js';
import { parseCompletion, PlannerResponseTooLargeError, readBounded } from './response.js';
import { expandCompactPlan } from './compact.js';

const JSON_CONTENT_TYPE = /^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)(?:\s*;|$)/i;
const SAFE_ERRORS = new Set([
  "Planner endpoint returned a non-success status",
  "Planner endpoint returned an unexpected content type",
  "Planner endpoint returned invalid JSON",
  "Planner endpoint returned an incomplete completion",
  "Planner endpoint returned invalid proposal JSON",
  "Planner endpoint returned invalid compact plan",
]);

function validateResponse(response: Response): void {
  if (response?.status !== 200) {
    // Never include server error bodies, URLs, or echoed credentials.
    throw new Error("Planner endpoint returned a non-success status");
  }
  const contentType = response.headers.get("content-type");
  if (!contentType || !JSON_CONTENT_TYPE.test(contentType)) {
    throw new Error("Planner endpoint returned an unexpected content type");
  }
}

/**
 * An HTTP-only adapter. Its output is never authority to call a capability:
 * the host runtime must validate names, arguments, permissions and effects.
 */
export function createOpenAICompatibleProvider(options: OpenAICompatibleProviderOptions): OpenAICompatibleProvider {
  const endpoint = validateEndpoint(options?.baseUrl);
  if (typeof options.model !== "string" || !options.model.trim()) {
    throw new TypeError("A model is required");
  }
  if (options.fetch !== undefined && typeof options.fetch !== "function") {
    throw new TypeError("fetch must be a function");
  }
  if (options.protocol !== undefined && !["standard", "compact"].includes(options.protocol)) {
    throw new TypeError("protocol must be standard or compact");
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError("timeoutMs must be a positive integer");
  }

  const model = options.model;
  const protocol = options.protocol ?? "standard";
  const fetchImpl = options.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new TypeError("A fetch implementation is required");
  }

  return {
    async propose(request: PlanRequest): Promise<unknown> {
      const body = buildRequestBody(model, request, protocol);

      const controller = new AbortController();
      let abortReason;
      let rejectOnAbort!: (reason: Error) => void;
      const aborted = new Promise<never>((_, reject) => {
        rejectOnAbort = reject;
      });
      // An already-aborted caller can reject before the race has been created.
      void aborted.catch(() => {});
      const onAbort = () => {
        abortReason = "Planning request aborted";
        controller.abort();
        rejectOnAbort(new Error(abortReason));
      };
      if (request.signal?.aborted) onAbort();
      else request.signal?.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => {
        abortReason = "Planning request timed out";
        controller.abort();
        rejectOnAbort(new Error(abortReason));
      }, timeoutMs);

      try {
        if (abortReason) throw new Error(abortReason);
        // Race as well as abort: custom fetch implementations may ignore signals.
        const response = await Promise.race([
          fetchImpl(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
            signal: controller.signal,
          }),
          aborted,
        ]);
        validateResponse(response);
        const bytes = await Promise.race([
          readBounded(response, controller.signal),
          aborted,
        ]);
        const proposal = parseCompletion(bytes);
        return protocol === "compact" ? expandCompactPlan(proposal, request.capabilities) : proposal;
      } catch (error) {
        if (abortReason) throw new Error(abortReason);
        if (error instanceof PlannerResponseTooLargeError) {
          throw new Error("Planner response exceeded the size limit");
        }
        // Only our own constant messages may escape; never expose fetch/server details.
        if (error instanceof Error && SAFE_ERRORS.has(error.message)) throw error;
        throw new Error("Planner request failed");
      } finally {
        clearTimeout(timer);
        request.signal?.removeEventListener("abort", onAbort);
      }
    },
  };
}
