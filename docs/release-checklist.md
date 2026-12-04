[English](release-checklist.md) · [Русский](release-checklist.ru.md)

# AIReachable release checklist

The workspace includes published packages, but it is not a
production-backed application. Core and Vue `0.2.0` are published;
the OpenAI-compatible provider remains at `0.1.0`. For future releases,
do not equate working tarballs with permission to publish.
MIT licensing and copyright (2026 Pavel Poroshin) are included in each
library archive. The repository URL is verified as
`https://github.com/pavel-up-lab/AIReachable`; npm account `pavel_poroshin`
owns the `@aireachable` organization. The OpenAI-compatible provider stays at
its published `0.1.0` version.

## Reproducible checks

From the repository root with Node.js 22, Corepack and pnpm:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm build
corepack pnpm typecheck
corepack pnpm test
corepack pnpm check:packages
```

`check:packages` builds packages, packs core/provider/Vue into temporary
archives, rejects missing distribution files or accidentally packaged source
and tests, installs them in an isolated consumer, and checks runtime exports
and Vue's resolved core dependency. Nothing is published or pushed.

For a **manual**, environment-dependent check, start an OpenAI-compatible
server at `http://127.0.0.1:8080/v1` with
`qwen3.8-flash-next-q2_0`, then run `corepack pnpm counter:model`.
Expect `status: "completed"` and `count: 2`; model output is not deterministic,
so a failure warrants inspection. This test is intentionally not in CI.

## Before a future publication

1. Reconfirm npm account `pavel_poroshin` has ownership of `@aireachable`,
   confirm the proposed versions are available, and review the
   AIReachable brand/trademark risk. Obtain the owner's explicit release authorization.
2. Follow the [versioning policy](release-policy.md), update the changelog and
   versions together, and verify the published repository URL in package metadata.
   The Node 22 floor still needs confirmation against browser/Vue targets.
3. Ensure the [CI workflow](../.github/workflows/ci.yml) passes on GitHub;
   do not publish from an unverified commit.
4. Perform independent security and privacy review of model input, host
   callbacks, URL routing, rate limits, credentials, and server-side
   authorization. The loopback-only Vite proxy is for local development, not a production backend.
5. Test the final archives and production application with a real, authorized
   model service; obtain user approval before publish/deploy. This checklist
   does not publish packages or deploy an application.

See the [integration guide](guide.md) and
[architecture boundaries](architecture/package-boundaries.md).
