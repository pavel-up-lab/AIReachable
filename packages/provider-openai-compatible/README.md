[English](README.md) · [Русский](README.ru.md)

# @capability-runtime/provider-openai-compatible

Optional AIReachable planner adapter for an application-supplied OpenAI-compatible
Chat Completions endpoint. It returns an untrusted JSON proposal, not tool calls.
Pass it to `@capability-runtime/core`; the core decides if any action can run.

```ts
import { createOpenAICompatibleProvider } from '@capability-runtime/provider-openai-compatible'

const planner = createOpenAICompatibleProvider({
  baseUrl: '/api/llm/v1', // Your application-owned same-origin proxy.
  model: 'your-model-name',
  timeoutMs: 30_000, // Optional; also accepts an app-provided fetch.
})
```

Requires a working HTTP(S) endpoint; the adapter does not launch a server or
set Authorization headers. **Do not put credentials in browser bundles.** Arrange
authentication, rate limiting, CORS and request handling in your own backend.
The example Vite proxy is development-only. The model sees the instruction,
registered descriptions, parameters and context, so omit sensitive data.
The source repository's `docs/guide.md` describes the request format and limits.

**Release candidate, not published.** The package name/scope are provisional.
