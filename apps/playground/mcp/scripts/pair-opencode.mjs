import { constants } from 'node:fs'
import { open, rename, unlink } from 'node:fs/promises'

const code = process.argv.at(-1)
if (!/^[a-f0-9]{32}$/.test(code ?? '')) {
  process.stderr.write('Usage: node scripts/pair-opencode.mjs <one-time-code>\n')
  process.exitCode = 1
} else {
  const codePath = process.env.PLAYGROUND_PAIR_CODE_FILE
  if (!codePath) throw new Error('Set PLAYGROUND_PAIR_CODE_FILE first')

  const pendingPath = `${codePath}.pending`
  const file = await open(
    pendingPath,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  )
  try {
    const info = await file.stat()
    if (!info.isFile() || (info.mode & 0o077) !== 0 || info.uid !== process.getuid())
      throw new Error('Pairing-code file must belong to you and be owner-only')

    await file.writeFile(`${code}\n`)
  } finally {
    await file.close()
  }
  try {
    await rename(pendingPath, codePath)
  } catch (error) {
    await unlink(pendingPath)
    throw error
  }
  process.stdout.write(
    'Pairing code ready. In OpenCode, connect the configured MCP server.\n',
  )
}
