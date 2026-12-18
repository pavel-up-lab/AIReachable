# P0 controlled-execution runtime

The security boundary is: **AI proposes. Runtime validates. Application
executes.** A planner, MCP client or WebMCP client can propose arguments, but
cannot supply a principal, grant itself a permission or approve an action.

## Requirement matrix

| Requirement | State | Implementation / boundary |
| --- | --- | --- |
| Input schema inference and validation | Implemented | `RuntimeSchema<T>` accepts the legacy parser or Standard Schema V1. `defineArguments` remains the zero-dependency simple path. |
| JSON Schema export | Implemented | Standard JSON Schema `input`/`output` converters target draft 2020-12. `exportOutputSchema` fails explicitly when conversion is unavailable; MCP rejects a tool without object-shaped input guidance. |
| Handler result validation | Implemented | `resultSchema` is checked after `execute`; only validated safe data is exposed in `CompletedStep.result`. `INVALID_RESULT` has an unknown outcome because the action may already have happened. |
| Effects, risk and policies | Implemented | New effects, `risk`, required permission scopes and confirmation policy are declarative. Legacy effects remain accepted. |
| Host-owned principal | Implemented | `getPrincipal` is runtime configuration. Proposal syntax rejects extra authority fields, and required permissions default-deny. |
| Unified adapter checks | Implemented | LLM uses `request`; MCP/WebMCP use `submit`; both enter the same step parser, policy, precondition and execution path. |
| Prepare / preview / confirm / commit | Implemented | A pending status is the prepared state and contains a structured preview, opaque one-use token and expiry. `commit(token, approval)` supports trusted UI, programmatic and external approvals; user-interactive policies reject programmatic approval. Legacy `confirm()` is trusted UI shorthand. |
| Replay, tampering and concurrent commit | Implemented in-process | Tokens are random, held by the runtime, and bound to the stored plan, principal, session-owned runtime and context revision. They are consumed before execution. This is not durable or distributed idempotency. |
| Revisioned context and preconditions | Implemented | `ContextEnvelope` freshness and revision are checked; permissions and `precondition` run before prepare and immediately before execution. |
| Entity resolution | Implemented | `resolveEntity` returns `resolved`, `ambiguous`, `not_found` or `stale` and never selects an ambiguous candidate. |
| Stable structured errors | Implemented | `RuntimeError` has stable code, safe message, retryability, outcome and trace ID. MCP and WebMCP return the same metadata. Raw exceptions and schema issues are not exposed. |
| Partial plans | Implemented | Existing completed/failed/unattempted progress is retained. |
| Deterministic conformance coverage | Implemented | `packages/core/src/conformance.test.ts` uses fake planner/host fixtures without a model; adapter suites cover common routing and MCP HTTP subject/session isolation. |
| Durable operation storage / distributed exactly-once | Out of scope | The runtime makes no such guarantee. |
| Atomic business-state check plus write | Host boundary | Put the authoritative check and mutation in one backend transaction. Runtime preconditions reduce stale execution but cannot create server atomicity. |
| Full result projection and persistent receipts | Out of scope | Validated results are returned per completed step only. |

## Capability contract

`schema` and optional `resultSchema` may implement the zero-dependency legacy
`parse` contract or Standard Schema V1. A Standard Schema library is not a Core
dependency. If it also implements Standard JSON Schema, Core derives planner
and adapter guidance from the same input schema. If a transport needs JSON
Schema and conversion is absent or throws, registration/adapter setup fails
rather than publishing a misleading schema.

Use the declarative effects `read`, `reversible-write`, `irreversible-write`
and `external-action`. `policy.permissions` is an AND-list. An absent
`getPrincipal` is an anonymous principal with no permissions, so a scoped
capability is denied. `authorize` remains available for compatibility and
application-specific checks, but neither mechanism replaces backend
authorization.

## Confirmation and outcomes

`request` or `submit` validates arguments, current state, host permissions and
preconditions before returning `pending`. Preview callbacks must be
side-effect-free. A trusted host commits with the exact `previewToken`; Core
then checks expiry, principal, context data/revision, permissions and
preconditions again. MCP and WebMCP never expose an approval operation, so a
headless client receives `INTERACTION_REQUIRED`.

The token protects one in-memory runtime instance. Process restart, multiple
runtime instances and distributed retries require host-owned durable
idempotency, which is outside this package. Once `execute` starts, cancellation,
a thrown exception or invalid output can leave the outcome unknown. Never
automatically retry an irreversible or external action with an unknown outcome.

## Error codes

The stable set is `INVALID_ARGUMENT`, `INVALID_RESULT`,
`CAPABILITY_NOT_FOUND`, `DENIED`, `STALE_CONTEXT`, `CONFLICT`,
`INTERACTION_REQUIRED`, `CONFIRMATION_EXPIRED`, `INVALID_CONFIRMATION`,
`RATE_LIMITED`, `TIMEOUT`, `CANCELLED`, `OUTCOME_UNKNOWN` and
`INTERNAL_ERROR`. Not every code is produced by Core itself; transports and
hosts use the same vocabulary. Public metadata contains only safe messages,
`retryable`, `outcome`, `traceId` and optional `retryAfterMs`.
