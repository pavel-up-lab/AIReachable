[English](release-policy.md) · [Русский](release-policy.ru.md)

# Versioning and publication policy

The three `0.1.0` packages have been published. `@aireachable/core` and
`@aireachable/vue` `0.2.0` are release candidates, **not yet published**;
`@aireachable/provider-openai-compatible` remains at `0.1.0`. The owner has
access to the `@aireachable` npm organization; the brand/trademark has not
been legally cleared.
Published releases use [Semantic Versioning](https://semver.org/):
patches fix behavior without intentional public API changes; minors add features
and, while version `0.x`, may contain clearly documented breaking changes.
After `1.0.0`, breaking public API changes require a major version.

Only package-root exports documented in the three package READMEs are public API;
internal `src/` and `dist/` subpaths are not supported. The library does not own
backend authorization or model credentials. For a release, update `CHANGELOG.md`,
package versions and workspace dependency ranges together, rebuild and retest
the exact archives. No automatic npm publish workflow is configured.

Before publication the owner must verify the final npm names and access rights,
check the confirmed GitHub repository URLs in the package metadata, review security/privacy,
run the [release checklist](release-checklist.md) and explicitly authorize the
publish. The MIT license and copyright notice are included in each library
package archive.
