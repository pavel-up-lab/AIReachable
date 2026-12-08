[English](README.md) · [Русский](README.ru.md)

# @aireachable/provider-openai-compatible

Optional HTTP implementation of AIReachable's `Planner` contract. Your application selects an OpenAI-compatible **Chat Completions** endpoint and model; this adapter requests a JSON plan, never executes functions. Pass it as `planner` to `@aireachable/core`, which treats the response as untrusted.

> Version `0.2.0` includes the optional compact protocol described below. This is a self-contained package reference; the repository's `docs/guide.md` walks through full application integration.

## Configure in your application

```ts
import { CapabilityRuntime } from '@aireachable/core'
import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'

const planner = createOpenAICompatibleProvider({
  baseUrl: '/api/llm/v1', // Application-owned same-origin proxy.
  model: 'your-model-name',
  timeoutMs: 30_000, // Optional; also the default.
  protocol: 'compact', // Optional; default 'standard'.
})

const runtime = new CapabilityRuntime({
  planner,
  capabilities, // Registered application functions, not supplied by this adapter.
  getContext: () => ({ screen: currentScreen }), // Plain non-secret snapshot.
})
```

In this **integration fragment**, `capabilities` and `currentScreen` are supplied by your app. `baseUrl` is the API prefix; the provider appends `/chat/completions`. It accepts an HTTP(S) URL or a same-origin path such as `/api/llm/v1`, without credentials, query or fragment. `model` is a nonempty string. `timeoutMs` must be a positive safe integer. `fetch?: typeof globalThis.fetch` lets the host supply its own transport (e.g. for an app-owned backend); the adapter itself does not add authentication or arbitrary headers.

## Wire contract

The adapter sends `POST <baseUrl>/chat/completions` with `Content-Type: application/json`, a `model`, `max_completion_tokens: 4096` and two `messages`. The system message requests only JSON of the form:

```json
{"steps":[{"capability":"registered name","args":{}}]}
```

The `description` is optional: it is a short plain-text explanation (up to 2048 UTF-8 bytes), not a permission or proof of execution. Plans without it remain valid. For no suitable action it requests `{"steps":[]}`. The user message content is a **JSON string** encoding `{ "instruction": "...", "capabilities": [{ "name": "...", "description": "...", "parameters": {} }], "context": {} }` (the optional `parameters` may be absent). No DOM, executable callbacks, `schema.parse`, availability, permission checks or effect policy are sent. Instruction, descriptions, parameters and context **are** sent to the endpoint: do not include secrets or sensitive state.

By default the system prompt requests only `steps`. Pass `{ includeDescription: true }` to `runtime.request(instruction, { includeDescription: true })` (or to `planner.propose({ instruction, capabilities, context, includeDescription: true })`) to ask for a description as well. This is a per-request preference, not part of the user-data JSON sent to the model. `false` or omission does not request it; the core still validates a description if the model returns one unexpectedly.

The adapter requires HTTP `200`, JSON content type and **one** choice with `finish_reason: "stop"` and `message.role: "assistant"` containing a nonempty JSON string. It parses that string and returns `unknown`. It does **not** use OpenAI tool/function calling, validate capability names or authorize an action; the core must do that. Provider transport/format failures reject `propose()`; when used through core they produce `planner_error`, with no model or server error body exposed to the UI.

### Optional compact plan format

`protocol: 'compact'` asks the model for `{"steps":[[index, args]]}` rather than repeated capability names. Indices are zero-based and refer **only to the catalog in that planning request**. For example, with catalog `[[0,"theme.set",...],[1,"layout.setColumns",...]]`, a response of `{"steps":[[0,{"value":"dark"}],[1,{"count":2}]]}` is reconstructed as:

```json
{"steps":[{"capability":"theme.set","args":{"value":"dark"}},{"capability":"layout.setColumns","args":{"count":2}}]}
```

Args remain objects, including for single-field actions. Compact responses may also include the same optional top-level `description`; it survives expansion. The provider rejects non-integer or out-of-range indices, malformed tuples, non-object args, invalid/oversized descriptions, excessive steps and oversized expanded output. It does **not** validate domain arguments or authorize execution: the core still checks the canonical plan and every step. `protocol: 'standard'` (the default) continues to accept the original plan without a description. The catalog and its descriptions are still sent to the model, so compact responses do not guarantee lower **total** token usage; compare request + response tokens and plan error rates on your own workload. No tool-calling or special model feature is required.

Requests and responses are each capped at 1 MiB. Default timeout is 30 seconds; an optional `PlanRequest.signal` also aborts the HTTP request. Abort and timeout race against custom `fetch` implementations that ignore signals. This does **not** cancel already executing host actions or undo previous steps.

## Deployment boundary

This package does not start a model server and does not provide API credentials, rate limiting, a production proxy or backend authorization. Keep tokens on your application backend; do not embed them in `VITE_*` or any browser bundle. The playground uses a loopback-restricted Vite dev proxy for local models; other endpoints connect directly and require CORS. Server-side permission checks and validation remain the application's responsibility.
