# ADR 0001: Developer-declared capability runtime for AI-controlled UI

[English](0001-capability-runtime.md) · [Русский](0001-capability-runtime.ru.md)

- **Status:** Accepted for product scope and safety rules; implementation choices remain open
- **Date:** 2026-12-04

## Context

The owner revised the product scope from **AI Forms** to framework-agnostic AI control of **any UI that developers describe**. A request may span screens and include application navigation, local state changes, and backend operations such as submit or delete. A form is one possible use case, not the boundary of the product. The AI must not infer executable actions by clicking DOM elements or discovering arbitrary application functions.

## Decision: owner-agreed rules

1. **Explicit capabilities, global discoverability.** Developers provide a global registry of named capabilities with descriptions, typed arguments, invocation handlers, availability/authorization conditions, and declared effects and confirmation policy. The registry describes what the app *could* do; its presence is not permission to execute. The host app supplies navigation as an application function, rather than a synthetic click. UI changes go through the app's own state management; in Vue integrations, the app's existing reactive state drives rendering, not direct DOM manipulation.
2. **The model proposes; the runtime decides.** The AI may propose an ordered sequence of registered capability invocations. Deterministic runtime validation rejects unknown capabilities and invalid typed arguments, and checks current context, authorization, and preconditions for each invocation immediately before execution. A prior plan or earlier authorization check does not grant future execution. Navigation can change the live context available to subsequent steps.
3. **Effects and confirmation are developer-classified.** The developer explicitly declares the consequences and confirmation requirement for each capability. Unknown effects require confirmation by default. Backend effects, including submit/delete, and autosave require confirmation unless the developer intentionally opts out. Local navigation or local state updates may run immediately **only when explicitly marked as not requiring confirmation**. Pause *before* any confirmation-gated invocation, show the proposed invocation and its declared consequences, and execute it only after confirmation and fresh validation. Confirmation is not a substitute for authorization.
4. **Stop on failure; report actual progress.** If a capability is unavailable, denied, fails validation, or errors during execution, stop the sequence immediately. Report the steps known to be completed, the failed or unavailable step, and the remaining unexecuted steps, with uncertainty called out where an operation's outcome is unknown. Do not promise rollback of already executed steps.
5. **Keep authority and data boundaries.** The backend continues to enforce its own authentication, authorization, and validation for backend effects. The model must be able to discover registered cross-screen capabilities so that it can plan navigation; discovery does not mean a capability is currently available or authorized. Avoid exposing secret descriptions or unrelated application data; provide only the live data necessary for planning. Do not treat model output as authority.

## Minimal runtime stages

1. **Register and describe:** the app declares capabilities, typed inputs, effects, confirmation policy, and execution-time conditions in the global registry.
2. **Select and propose:** construct a minimized, non-secret model context from relevant descriptions and current app context; receive an ordered proposal, not executable authority.
3. **Validate and gate:** resolve each proposed step against the registry, check typed arguments and live conditions, pause for confirmation when required, then recheck conditions before invoking.
4. **Invoke and account:** call the developer-provided function, refresh context for the next step, or stop on unavailability/error; report confirmed completions and untouched remainder without implying transactionality.

The separation between proposal and invocation is the architectural boundary. The runtime cannot generally preview or diff arbitrary function side effects: a confirmation UI describes the invocation and **developer-declared** consequences, not a guaranteed simulation of the resulting state.

## Consequences and non-goals

- Developers must maintain accurate capability descriptions, effect declarations, preconditions, and backend protections. A misleading declaration cannot be corrected by the AI or a generic preview.
- Cross-screen workflows are possible without granting the model blanket access to all functions or all user data; each step can become unavailable as state or permissions change.
- **Non-goals:** AI Forms as the sole product, DOM automation or arbitrary function discovery, automatic execution of all globally registered actions, bypassing backend authorization, universal preview/diff, guaranteed rollback or atomic multi-step transactions, and claiming that user confirmation makes an action safe by itself.

## Open architectural decisions (not yet owner-approved)

- The concrete registry/schema API, capability naming and versioning, and integration adapters for different UI frameworks.
- How to make the global capability catalog discoverable by the model as it grows without hiding cross-screen routes; how to redact live context and diagnostics.
- How to represent dynamic argument sources, unavailable actions, and partial/uncertain outcomes in the planner/runtime protocol.
- Confirmation granularity and expiry, revalidation after a pause, concurrency/stale-state handling, and idempotency/retry strategy for backend effects.
- How to test developer declarations against actual effects and expose audit/observability without leaking sensitive arguments.
- Product naming: **AIReachable** was selected as the working name after **Intent UI** was found to belong to an unrelated project at [intentui.com](https://intentui.com/). No trademark, domain, or npm namespace has been cleared; package names remain provisional.

## References

- [Vue documentation: Reactivity in Depth](https://vuejs.org/guide/extras/reactivity-in-depth.html) — context for the Vue adapter's use of existing reactive state.
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) — server-side enforcement and permission checks on every request.
