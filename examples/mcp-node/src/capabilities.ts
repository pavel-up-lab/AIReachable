import { defineCapability } from '@aireachable/core'
import type { McpRuntimeOptions } from '@aireachable/mcp'

/** Separate, synthetic state per authenticated subject and MCP session. */
export function createNoteOptions(subject: string): McpRuntimeOptions {
  const note = { title: 'Release notes', archived: false }

  const read = defineCapability({
    name: 'note.read',
    description: 'Read the note (the host logs its title, not the MCP result)',
    args: { id: { type: 'string' } },
    effect: 'local',
    confirmation: 'none',
    available: ({ id }) => id === 'n1' && !note.archived,
    execute: () => {
      process.stderr.write(`note for ${subject}: ${note.title}\n`)
    },
  })

  const archive = defineCapability({
    name: 'note.archive',
    description: 'Archive note n1; requires explicit host confirmation',
    args: { id: { type: 'string' } },
    effect: 'backend',
    available: ({ id }) => id === 'n1' && !note.archived,
    authorize: () => subject === 'alice',
    execute: () => {
      note.archived = true
      process.stderr.write(`archived note for ${subject}\n`)
    },
  })

  return {
    capabilities: [read, archive],
    getContext: () => ({ subject, archived: note.archived }),
    // submit() handles MCP tool calls without consulting the application's planner.
    planner: { propose: async () => ({ steps: [] }) },
  }
}
