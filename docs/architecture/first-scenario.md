# First scenario: "Open the project, update its details, and submit"

[English](first-scenario.md) · [Русский](first-scenario.ru.md)

This is a concrete *synthetic* first user journey and **target/testable design**, not a claim that the current library or demo implements every step. In particular, the current library/demo does **not** generate a generic diff or persist changes to a real backend; the playground POSTs fictional data to JSONPlaceholder, which only simulates a response. The scope is any UI that a developer describes through registered functions and descriptions, not form automation. The example happens to include a project-details form and a list, but the library's unit of action is a developer-exposed capability, not a DOM element, route, or form field. No real project, backend, or domain data is assumed here.

## Host application and request

Imagine a Vue project-management application with a project list screen and a project details screen. On the details screen, reactive state exposes a project title, a nested delivery target date, and a list of milestones. The host offers functions to navigate to a project, edit specific draft fields, add a milestone, and submit the draft to its backend. Changes reflected by Vue's reactive state are the observable result of those functions; AIReachable does not click DOM nodes, bind to a router, discover arbitrary functions, or write directly to readonly state.

The user asks: **"Open the Atlas project, change the delivery target to June 18, add a milestone called Accessibility review, and submit the changes."** The name and date are illustrative; the application must identify the actual target and permissions in its live context.

The developer opts in only the needed functions and describes their effects. For example, this is **nonbinding pseudocode**, not a prescribed API or a commitment to particular signatures:

```text
register({
  description: "Open a project by its currently listed ID",
  function: openProject(projectId),
  effect: "local navigation",
  confirmation: "developer explicitly opts out"
})
register({
  description: "Set the delivery target in the editable project draft",
  function: setDeliveryTarget(projectId, date),
  effect: "local draft edit (only if this action truly does not autosave)",
  confirmation: "developer explicitly opts out"
})
register({
  description: "Add a milestone to the editable project draft",
  function: addMilestone(projectId, label),
  effect: "local draft edit (only if this action truly does not autosave)",
  confirmation: "developer explicitly opts out"
})
register({
  description: "Submit this project's draft to the backend",
  function: submitProject(projectId),
  effect: "backend action",
  confirmation: "required by default"
})
```

Registration and discovery are global to the application: the AI can discover the navigation and project-editing capabilities even before opening the details screen. Whether a capability can be **executed** depends on the current screen, state, and authorization. The host supplies enough live context to identify the project and check current availability and permissions; it need not expose an entire application or its DOM. A function's description is guidance, not proof of its effects or a grant of permission. The host remains responsible for authorization and for accurately declaring side effects. If an edit function autosaves, it is backend-affecting even when it looks like a field update: it follows the backend confirmation rule, not the local-draft rule. Unknown effects require confirmation by default. Developers may intentionally opt out of confirmation for backend/autosave actions, but the library must not infer that opt-out from the action's name. Developer-declared no-confirmation is what permits the local navigation and genuinely local draft edits above to run without prompts.

## Happy path

1. AIReachable receives the request and reads the current live context. It resolves "Atlas" to one currently listed project ID. It verifies `openProject` is registered, available, and permitted for that ID, then calls it without confirmation because the developer explicitly declared local navigation does not require confirmation. Vue reactive state now identifies the opened project.
2. AIReachable reads the *new* live context rather than treating the original project-list context as still valid. It checks that the opened ID is Atlas, the delivery target and milestone list are editable through the registered functions, and the proposed date and label meet the host's constraints. It invokes `setDeliveryTarget` and `addMilestone` one at a time, checking actual live context and permission before **each** call. They require no confirmation only because these registrations explicitly describe purely local draft edits and opt out. The host functions update the draft; Vue reactive state exposes the resulting date and list.
3. Before submission, AIReachable reads the actual draft and, where the previous values and current draft can be deterministically observed, shows the user a local change summary: for example, "Atlas delivery target: previous value → June 18; milestones: + Accessibility review." It does not invent an old value if unavailable. It describes `submitProject` honestly as a backend submission that may persist the draft and could fail or have other declared effects; it cannot promise a preview of the arbitrary backend outcome.
4. AIReachable verifies against the latest live context that the draft, project ID, registration, and authorization still match the proposed submission. It asks for confirmation because submission has a backend effect and the developer has not opted out. Only after the user confirms does it recheck live context and permission immediately before calling `submitProject`. It reports what the call actually completed, based on the action result and observable state, without claiming server persistence merely because the call was attempted.

The AI's proposed steps and arguments are untrusted input. Every invocation must be checked against the *actual* currently registered function, live context, parameters, effects/confirmation policy, and permission; a plausible generated plan cannot bypass those checks.

## Interruptions and honest reporting

- **Stale context:** If Atlas disappears from the list before navigation, the selected ID changes, or the draft changes while awaiting submit confirmation, stop and refresh/revalidate instead of invoking a stale action. Ask the user again where the changed draft or effect makes prior confirmation inapplicable. Do not silently submit a different project or draft.
- **Unavailable or unauthorized:** If opening is permitted but editing or submission is not currently authorized, stop before the prohibited call. Report navigation as completed, any edits that really completed as completed, the blocked step as failed/not permitted, and later steps as unattempted. A registered function alone does not establish authorization.
- **Action error:** If `addMilestone` fails after a local date edit, stop; report opening and the date edit as completed, milestone addition as failed, and submission as unattempted. If submit errors or its outcome is uncertain, report the attempt and uncertainty precisely, not a successful save. Do not promise rollback of earlier steps.
- **Declined confirmation:** If the user declines submission, do not call `submitProject`. Report completed local edits and submission as declined/unattempted. If a proposed edit actually autosaves, request confirmation *before that edit* by default; declining it means the edit and subsequent actions remain unattempted.

## Minimal acceptance criteria

- The example can open a project, change a nested draft field, extend a draft list, and submit using only registered, available, authorized host functions; it never relies on DOM clicking, router integration, arbitrary function discovery, or writes to readonly state.
- The runtime checks each step and its arguments against live context and permission at execution time, including after navigation and immediately before a confirmed submission.
- Explicitly no-confirmation local navigation and genuinely local edits proceed without prompts; backend and autosave effects require confirmation by default, unknown effects also require confirmation, and intentional developer opt-out is respected.
- Before submission the user sees the actual deterministically observable local draft/diff and a truthful description of the possible backend effect, not a fabricated prediction of what the backend will do.
- Stale, forbidden, errored, and declined paths stop safely and distinguish completed, failed or declined, and unattempted steps, with no rollback guarantee.

This first scenario does **not** require every future action to support a universal reversible preview. A visible local draft/diff is useful where observable; navigation, irreversible actions, asynchronous effects, and backend outcomes may not admit such a preview. This document defines a target/testable journey and boundaries, not a claim that the current library/demo produces a generic diff, a real backend integration, or a concrete registration API.
