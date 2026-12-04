import { CapabilityRuntime } from '@capability-runtime/core'
import type { Capability, Planner } from '@capability-runtime/core'

// Separate from the Vue playground: no UI, LLM, server, or external API.
// The host owns the data, permissions, and persistence functions.
export type Note = { id: string; title: string; archived: boolean }
export type Desk = {
  notes: Note[]
  currentId: string | null
  canArchive: boolean
  archivedIds: string[]
}

export function createDesk(planner: Planner): { desk: Desk; runtime: CapabilityRuntime } {
  const desk: Desk = {
    notes: [{ id: 'n1', title: 'Release notes', archived: false }],
    currentId: null,
    canArchive: true,
    archivedIds: [],
  }

  function note(id: string): Note | undefined {
    return desk.notes.find((item) => item.id === id)
  }

  // Exact argument schemas: no model-supplied extra properties or coercions.
  const idSchema = {
    parse(input: unknown): { id: string } {
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          Object.keys(input).length !== 1 || !Object.hasOwn(input, 'id') ||
          typeof (input as { id: unknown }).id !== 'string') {
        throw new Error('Expected an id')
      }
      return { id: (input as { id: string }).id }
    },
  }

  const open: Capability<{ id: string }> = {
    name: 'note.open',
    description: 'Open a note from the list by id',
    parameters: { type: 'object', additionalProperties: false, required: ['id'],
      properties: { id: { type: 'string' } } },
    schema: idSchema,
    effect: 'local',
    confirmation: 'none',
    available: ({ id }) => Boolean(note(id) && !note(id)?.archived),
    execute: ({ id }) => { desk.currentId = id },
  }

  const archive: Capability<{ id: string }> = {
    name: 'note.archive',
    description: 'Archive an opened note through the host-owned persistence function',
    parameters: { type: 'object', additionalProperties: false, required: ['id'],
      properties: { id: { type: 'string' } } },
    schema: idSchema,
    effect: 'backend', // Confirmation is required by default.
    available: ({ id }) => desk.currentId === id && Boolean(note(id) && !note(id)?.archived),
    authorize: () => desk.canArchive, // Also checked again after confirmation.
    execute: ({ id }) => {
      const current = note(id)
      if (!current) throw new Error('Note disappeared')
      // In an actual app, its backend must ALSO enforce authorization.
      current.archived = true
      desk.archivedIds.push(id)
      desk.currentId = null
    },
  }

  const runtime = new CapabilityRuntime({
    planner,
    capabilities: [open, archive],
    getContext: () => ({
      currentId: desk.currentId,
      notes: desk.notes.map(({ id, title, archived }) => ({ id, title, archived })),
      // Permission is intentionally NOT in model context. authorize() reads it live.
    }),
  })

  return { desk, runtime }
}
