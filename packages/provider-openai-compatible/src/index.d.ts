export interface PlanRequest {
  instruction: string;
  capabilities: Array<{
    name: string;
    description: string;
    parameters?: unknown;
  }>;
  context: unknown;
  signal?: AbortSignal;
}

export interface OpenAICompatibleProviderOptions {
  /** Full API prefix, e.g. /api/openai/v1 through a same-origin dev proxy. */
  baseUrl: string;
  model: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

export interface OpenAICompatibleProvider {
  /** Returns untrusted parsed JSON; the core must validate every proposed step. */
  propose(request: PlanRequest): Promise<unknown>;
}

export declare function createOpenAICompatibleProvider(
  options: OpenAICompatibleProviderOptions,
): OpenAICompatibleProvider;
