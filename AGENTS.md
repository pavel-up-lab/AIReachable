# Repository instructions

Read [docs/codestyle.md](docs/codestyle.md) before writing or editing code.
Follow it in every workspace project; `packages/*/src/` shows the reference
style. Keep public behavior, safety checks and confirmation semantics intact.

Use the root Prettier config. Run `corepack pnpm format` for edited package code
and `corepack pnpm format:check` before finishing. Run build, typecheck and
tests after code changes. Prettier does not enforce descriptive names or
logical spacing: review those against the guide as well.
