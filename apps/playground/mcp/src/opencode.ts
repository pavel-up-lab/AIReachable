import { constants } from 'node:fs'
import { open, unlink } from 'node:fs/promises'
import { connectPlaygroundProxy } from './stdio-proxy.js'

const codePath = process.env.PLAYGROUND_PAIR_CODE_FILE
if (!codePath)
  throw new Error('Set PLAYGROUND_PAIR_CODE_FILE to a private pairing-code file')

const handle = await open(codePath, constants.O_RDONLY | constants.O_NOFOLLOW)
let code: string
try {
  const file = await handle.stat()
  if (!file.isFile() || (file.mode & 0o077) !== 0 || file.uid !== process.getuid?.())
    throw new Error('Pairing-code file must belong to you and be owner-only')

  code = (await handle.readFile('utf8')).trim()
} finally {
  await handle.close()
}
if (!/^[a-f0-9]{32}$/.test(code)) throw new Error('Invalid playground pairing code')

// Remove the one-time file before attempting pairing; failure requires a new code.
await unlink(codePath)
await connectPlaygroundProxy({
  code,
  port: Number(process.env.PLAYGROUND_BRIDGE_PORT ?? 3002),
})
