# Code style

This is the style for new code and changes throughout the repository. The files
in `packages/*/src/` are the reference for production TypeScript. Apply the same
principles to tests, examples and the playground when editing them; do not
reformat unrelated files just to satisfy this guide.

## Formatting

- Use the root `.prettierrc.json`: two spaces, no tabs or semicolons, single
  quotes, trailing commas, parentheses around arrow parameters and an
  88-character print width. Run `corepack pnpm format` for package source,
  tests, apps and examples, and `corepack pnpm format:check` before committing.
- Do not squeeze multiple operations onto one line to avoid line breaks.
- Use one blank line between logical stages: input checks, data preparation,
  side effects, result assembly and return. Put a blank line between a
  condition's definition and its `if`, and between separate validation checks
  when it makes the flow easier to scan. Keep related declarations together;
  avoid gratuitous empty lines inside objects, parameter lists or tiny blocks.
- Prettier preserves intentional blank lines but does not insert them. Review
  spacing by eye; do not assume `format:check` validates it.

## Names and conditions

- Give internal values names that explain their role: `pendingPlan`,
  `contextBeforeChecks`, `argumentsToExecute`, not `data`, `tmp` or `x`.
  Public API names and serialized field names must follow their contracts.
- Give meaningful limits, indexes, regular expressions, option sets and
  protocol-specific strings named constants near their use. Keep ordinary
  language primitives (`0`, `1`, `true`, `false`, `null`), discriminants,
  object keys and error messages inline when naming them would obscure meaning.
- Prefer a named predicate for a compound, security-sensitive or otherwise
  non-obvious `if`, such as `isInvalidStepList` or `requiresConfirmation`.
  Keep an obvious guard direct when an intermediate boolean would add no
  information. Preserve short-circuit order, getter/callback invocation
  counts and TypeScript narrowing when extracting conditions.

## Structure and behavior

- Keep pure transformation and validation separate from I/O and mutable
  runtime state when that makes the code clearer. Avoid helpers introduced
  only to move one readable line elsewhere.
- Preserve validation order, confirmation and authorization boundaries,
  cancellation, error messages, public API and wire format during style work.
- Use focused tests for behavior changes; run `corepack pnpm build`,
  `corepack pnpm typecheck`, `corepack pnpm test` and
  `corepack pnpm format:check` after edits.

CI checks Prettier formatting. Naming, logical grouping and blank lines are
review rules rather than claims of automatic enforcement.
