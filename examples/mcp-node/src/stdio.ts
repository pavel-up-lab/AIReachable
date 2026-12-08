import { connectStdio } from '@aireachable/mcp'
import { createNoteOptions } from './capabilities.js'

// Local MCP client owns the process. Do not write application logs to stdout.
await connectStdio(createNoteOptions('alice'))
