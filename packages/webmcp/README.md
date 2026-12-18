# @aireachable/webmcp

WebMCP can describe and propose, but cannot approve. Proposals enter the same
Core policy and execution path and a pending response carries the stable
`INTERACTION_REQUIRED` error metadata. The host owns principals, confirmation
and authoritative backend authorization.

Optional WebMCP adapter for an **external planner**. The browser agent reads
`aireachable.describe` to receive the current context and the names, descriptions
and parameter schemas of available actions, then submits its own proposal through
`aireachable.submit`. The application never sends that proposal to its own model.

```ts
import { CapabilityRuntime } from '@aireachable/core'
import { registerPlanTools } from '@aireachable/webmcp'

const runtime = new CapabilityRuntime(options)
const registration = await registerPlanTools({
  describe: () => runtime.describe(),
  submit: (proposal, signal, context) =>
    runtime.submit(proposal, signal, context),
})

// On application teardown:
registration?.abort()
```

`submit` accepts the exact `context` returned by `describe` plus a proposal such
as `{ "context": { ... }, "steps": [{ "capability": "project.navigate",
"args": { "projectId": "p1" } }] }`. If the context has changed since discovery,
the runtime returns `stale_planning` without running the plan.
The runtime validates the entire proposal and checks each step (schema,
availability, authorization, confirmation and stale state). Pending approvals
stay in the application UI. The submission tool returns status and step counts
only, not plan arguments or context; `describe` intentionally exposes the host's
context to the external planner. Use only data suitable for disclosure to an agent.

Registration is explicit and returns `null` if WebMCP is unavailable or
registration fails. Abort the registration on teardown. WebMCP execution
cancellation is forwarded to the runtime via the request signal. If the page
also uses a local model, coordinate both modes in the host to avoid concurrent
plans.
