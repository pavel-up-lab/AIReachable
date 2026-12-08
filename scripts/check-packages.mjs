import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = new URL('../', import.meta.url)
const directory = mkdtempSync(join(tmpdir(), 'aireachable-rc-'))
const names = ['core', 'provider-openai-compatible', 'vue', 'webmcp']
const expectedVersions = {
  core: '0.3.0',
  'provider-openai-compatible': '0.2.0',
  vue: '0.3.0',
  webmcp: '0.3.0',
}
const archives = []

for (const name of names) {
  const result = JSON.parse(execFileSync('corepack', [
    'pnpm', '--filter', `@aireachable/${name}`, 'pack', '--pack-destination', directory, '--json',
  ], { cwd: root, encoding: 'utf8' }))
  const paths = result.files.map((file) => file.path)
  for (const required of ['package.json', 'dist/index.js', 'dist/index.d.ts', 'README.md', 'README.ru.md', 'LICENSE']) {
    if (!paths.includes(required)) throw new Error(`${name}: missing ${required}`)
  }
  if (paths.some((path) => path.startsWith('src/') || path.startsWith('test/'))) {
    throw new Error(`${name}: package contains unpublished sources or tests`)
  }
  archives.push(result.filename)
}

writeFileSync(join(directory, 'consumer.mjs'), `
import { CapabilityRuntime } from '@aireachable/core'
import { createOpenAICompatibleProvider } from '@aireachable/provider-openai-compatible'
import { useCapabilityRuntime } from '@aireachable/vue'
import { registerPlanTools } from '@aireachable/webmcp'
const result = await new CapabilityRuntime({
  planner: { propose: async () => ({ steps: [] }) },
  capabilities: [], getContext: () => ({}),
}).request('noop')
if (result.status !== 'no_changes' || typeof createOpenAICompatibleProvider !== 'function' ||
    typeof useCapabilityRuntime !== 'function' ||
    typeof registerPlanTools !== 'function') throw new Error('Public API smoke check failed')
`)
writeFileSync(join(directory, 'package.json'), '{"type":"module"}')
// The consumer's only dependencies are the generated tarballs and the Vue peer.
const installed = spawnSync('npm', [
  'install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefix', directory, ...archives, 'vue@^3.5.0',
], { cwd: directory, encoding: 'utf8' })
if (installed.status !== 0) throw new Error(`Consumer installation failed: ${installed.stderr}`)
for (const name of names) {
  const manifest = JSON.parse(readFileSync(join(directory, 'node_modules', '@aireachable', name, 'package.json'), 'utf8'))
  if (manifest.private) throw new Error(`${name}: still private`)
  if (manifest.version !== expectedVersions[name]) throw new Error(`${name}: unexpected version`)
  if (manifest.license !== 'MIT' || manifest.author !== 'Pavel Poroshin') {
    throw new Error(`${name}: missing release metadata`)
  }
}
const vueManifest = JSON.parse(readFileSync(join(directory, 'node_modules', '@aireachable', 'vue', 'package.json'), 'utf8'))
if (vueManifest.dependencies['@aireachable/core'] !== '^0.3.0') {
  throw new Error('Vue package must have a resolved core dependency')
}
const webmcpManifest = JSON.parse(readFileSync(join(directory, 'node_modules', '@aireachable', 'webmcp', 'package.json'), 'utf8'))
if (webmcpManifest.dependencies['@aireachable/core'] !== '^0.3.0') {
  throw new Error('WebMCP package must have a resolved core dependency')
}
execFileSync(process.execPath, [join(directory, 'consumer.mjs')], { cwd: directory, stdio: 'inherit' })
console.log('Packaged consumer smoke check passed')
