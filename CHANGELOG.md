# Changelog

This project follows [Semantic Versioning](https://semver.org/) starting with
its first published version. While the version remains `0.x`, breaking API
changes may require a new minor release. The initial `0.1.0` packages have been published.

## Unreleased

- Add Standard Schema V1 input/output validation and Standard JSON Schema
  export without coupling Core to a schema library.
- Add declarative effects, risk, host-owned principals, permission policies,
  revisioned context, preconditions and explicit entity-resolution outcomes.
- Add one-use expiring preview tokens and trusted UI/programmatic/external
  commit paths, with repeated checks before execution.
- Add stable redacted runtime errors across Core, MCP and WebMCP, including
  conservative unknown-outcome reporting after handler/output failures.
- Add a deterministic P0 conformance suite and document security, atomicity
  and durability boundaries.

## 0.2.0 — OpenAI-compatible provider (prepared)

- Add an optional compact indexed-plan wire format to the OpenAI-compatible
  provider. The provider expands request-local indices into canonical plans
  before handing them to the unchanged core. The published default format
  remains unchanged; playground exposes the opt-in switch.

## 0.2.0 — core and Vue (published)

- Added optional positional `defineCapability` and `createCapabilityBuilder` helpers
  for more concise authoring while keeping the `CapabilityRuntime` contract.
- Added `defineArguments` for strict simple JSON objects shared by argument
  validation and planner guidance, and inline `args` fields in `defineCapability`;
  added status helpers and metadata-only events.
- Added a readonly `pending` computed ref to the Vue adapter.
- Made developer-side registration errors identify the invalid field; kept
  untrusted model errors generic. Inline `args` now supports strict nested
  objects and homogeneous arrays with bounded lengths.
- Freeze generated argument guidance to prevent drift from validation, with
  regression tests for shape mutation, depth, size and dangerous keys.
- Demonstrate nested checklist arguments and invalid-item handling in the
  framework-free desk example.
- Add regression tests for the original constructor and handwritten schema API,
  including independent planner hints and backend confirmation.
- Add `summarizePlan` for argument-free UI progress with explicit failed-step
  reason and uncertain external outcome.

## 0.1.0 — initial published packages

- Framework-independent capability runtime with explicit validation, live checks,
  confirmation and structured partial-progress results.
- Optional OpenAI-compatible Chat Completions planner and headless Vue adapter.
- English and Russian integration and package documentation, examples, release
  archive checks and a CI workflow.
