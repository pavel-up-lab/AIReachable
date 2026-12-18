[English](README.md) · [Русский](README.ru.md)

# AIReachable

AIReachable runs **application-registered functions proposed by a planner**. The model sees their names, descriptions, argument hints and a small application-provided context; it does not inspect components or click the DOM. The framework-independent core validates each proposal and asks for confirmation by default.

## Install from npm

| Package | Purpose |
| --- | --- |
| [`@aireachable/core`](https://www.npmjs.com/package/@aireachable/core) | Framework-independent runtime |
| [`@aireachable/vue`](https://www.npmjs.com/package/@aireachable/vue) | Vue 3 adapter |
| [`@aireachable/provider-openai-compatible`](https://www.npmjs.com/package/@aireachable/provider-openai-compatible) | OpenAI-compatible planner |
| [`@aireachable/webmcp`](https://www.npmjs.com/package/@aireachable/webmcp) | Connect an external browser agent via WebMCP |
| [`@aireachable/mcp`](https://www.npmjs.com/package/@aireachable/mcp) | Node.js MCP server adapter (stdio and Streamable HTTP) |

```sh
npm install @aireachable/core @aireachable/vue @aireachable/provider-openai-compatible
```

Install only the packages your application needs; Vue, the provider and WebMCP are optional.

## Documentation

| If you want to… | Read |
| --- | --- |
| Connect the library to an application | [Integration walkthrough](docs/guide.md) |
| Register actions and handle plans, confirmation and failures | [`@aireachable/core` reference](packages/core/README.md) |
| Configure an OpenAI-compatible model endpoint | [HTTP provider reference](packages/provider-openai-compatible/README.md) |
| Integrate with Vue 3 | [Vue adapter reference](packages/vue/README.md) |
| Connect an external browser agent | [WebMCP adapter reference](packages/webmcp/README.md) |
| Connect an external Node.js MCP client | [MCP adapter reference](packages/mcp/README.md) · [Runnable example](examples/mcp-node/README.md) |
| Understand package boundaries | [Architecture](docs/architecture/package-boundaries.md) |
| Review the controlled-execution security model and P0 matrix | [P0 runtime](docs/p0-runtime.md) |
| Check archives and remaining release gates | [Release checklist](docs/release-checklist.md) |
| Review versioning and ownership | [Release policy](docs/release-policy.md) · [MIT license](LICENSE) |
| Follow the project code style | [Code style](docs/codestyle.md) |

`packages/` contains the library; `examples/counter`, `examples/desk` and `examples/mcp-node` are small consumers; `apps/playground` is a Vue test application. Application code and its backend remain separate from the library.

## Run from the repository

Use Node.js 22, Corepack and the pnpm version pinned in `package.json`:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm format:check
corepack pnpm build
corepack pnpm typecheck
corepack pnpm test
corepack pnpm check:packages
```

For an offline counter without a model: `corepack pnpm --filter @aireachable/example-counter start`. For the live counter: run an OpenAI-compatible server at `http://127.0.0.1:8080/v1` with model `qwen3.8-flash-next-q2_0`, then run `corepack pnpm counter:model`. See the [playground instructions](apps/playground/README.md) for a UI example; it uses only synthetic data and a development-only model proxy.

The governing principle is **AI proposes. Runtime validates. Application
executes.** The application owns the executable functions, trusted principal,
server-side authorization, credentials and persistence. A multi-step plan can
stop after some steps have executed: there is no automatic rollback,
exactly-once guarantee or guarantee that a backend operation is idempotent.
