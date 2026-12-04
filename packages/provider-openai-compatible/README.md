[English](README.md) · [Русский](README.ru.md)

# @aireachable/provider-openai-compatible

Optional HTTP implementation of AIReachable's `Planner` contract. Your application selects an OpenAI-compatible **Chat Completions** endpoint and model; this adapter requests a JSON plan, never executes functions. Pass it as `planner` to `@aireachable/core`, which treats the response as untrusted.

> Version `0.1.0` is published and unchanged for this release. This is a self-contained package reference; the repository's `docs/guide.md` walks through full application integration.

## Configure in your application

```ts
import { CapabilityRuntime } from '@aireachable/core'
import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'

const planner = createOpenAICompatibleProvider({
  baseUrl: '/api/llm/v1', // Application-owned same-origin proxy.
  model: 'your-model-name',
  timeoutMs: 30_000, // Optional; also the default.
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

For no suitable action it requests `{"steps":[]}`. The user message content is a **JSON string** encoding `{ "instruction": "...", "capabilities": [{ "name": "...", "description": "...", "parameters": {} }], "context": {} }` (the optional `parameters` may be absent). No DOM, executable callbacks, `schema.parse`, availability, permission checks or effect policy are sent. Instruction, descriptions, parameters and context **are** sent to the endpoint: do not include secrets or sensitive state.

The adapter requires HTTP `200`, JSON content type and **one** choice with `finish_reason: "stop"` and `message.role: "assistant"` containing a nonempty JSON string. It parses that string and returns `unknown`. It does **not** use OpenAI tool/function calling, validate capability names or authorize an action; the core must do that. Provider transport/format failures reject `propose()`; when used through core they produce `planner_error`, with no model or server error body exposed to the UI.

Requests and responses are each capped at 1 MiB. Default timeout is 30 seconds; an optional `PlanRequest.signal` also aborts the HTTP request. Abort and timeout race against custom `fetch` implementations that ignore signals. This does **not** cancel already executing host actions or undo previous steps.

## Deployment boundary

This package does not start a model server and does not provide API credentials, rate limiting, a production proxy or backend authorization. Keep tokens on your application backend; do not embed them in `VITE_*` or any browser bundle. The playground uses a loopback-restricted Vite dev proxy for local models; other endpoints connect directly and require CORS. Server-side permission checks and validation remain the application's responsibility.
