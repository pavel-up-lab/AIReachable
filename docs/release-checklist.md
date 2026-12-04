[English](release-checklist.md) · [Русский](release-checklist.ru.md)

# AIReachable release-candidate checklist

The workspace is a **release candidate for local integration**, not a
production-backed application or a published npm release. Do not equate
working tarballs with permission to ship them under the provisional scope.
There is **no license file yet**: the archives are mechanically installable
but must not be published until the owner selects and adds a license.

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

## Before any actual publication

1. Verify the **AIReachable** brand, npm organization and final `@.../*` scope;
   replace provisional `@capability-runtime/*` names in all manifests, imports,
   lockfile and docs. Obtain the owner's explicit release authorization.
2. Freeze the API contract or explicitly mark its breaking-change policy;
   publish changelog, license, repository URLs and a supported runtime matrix.
   Current `0.1.0` and Node 22 floor are provisional.
3. Set up CI for a clean install, build, typecheck, tests and tarball consumer
   check. Decide supported Node/browser/Vue versions and test those targets.
4. Perform independent security and privacy review of model input, host
   callbacks, URL routing, rate limits, credentials, and server-side
   authorization. The development Vite proxy is **not** a production backend.
5. Test the final archives and production application with a real, authorized
   model service; obtain user approval before publish/deploy. No package is
   currently published or deployed by this checklist.

See the [integration guide](guide.md) and
[architecture boundaries](architecture/package-boundaries.md).
