import { createCapabilityBuilder, defineCapability } from '@aireachable/core'
import type { CapabilityRuntime, Planner } from '@aireachable/core'

// Separate from the Vue playground: no UI, LLM, server, or external API.
// The host owns the data, permissions, and persistence functions.
export type Note = { id: string; title: string; archived: boolean; checklist: string[] }
export type Desk = {
  notes: Note[]
  currentId: string | null
  canArchive: boolean
  archivedIds: string[]
}

export function createDesk(planner: Planner): {
  desk: Desk
  runtime: CapabilityRuntime
} {
  const desk: Desk = {
    notes: [{ id: 'n1', title: 'Release notes', archived: false, checklist: [] }],
    currentId: null,
    canArchive: true,
    archivedIds: [],
  }

  function findNote(id: string): Note | undefined {
    return desk.notes.find((item) => item.id === id)
  }

  function openNote({ id }: { id: string }) {
    desk.currentId = id
  }

  function canOpen({ id }: { id: string }) {
    const targetNote = findNote(id)
    return Boolean(targetNote && !targetNote.archived)
  }

  function setChecklist({
    note: target,
    items,
  }: {
    note: { id: string }
    items: { title: string }[]
  }) {
    const current = findNote(target.id)
    if (!current) throw new Error('Note disappeared')

    current.checklist = items.map(({ title }) => title)
  }

  function canSetChecklist({ note: target }: { note: { id: string } }) {
    if (desk.currentId !== target.id) return false

    const targetNote = findNote(target.id)
    return Boolean(targetNote && !targetNote.archived)
  }

  function archiveNote({ id }: { id: string }) {
    const current = findNote(id)
    if (!current) throw new Error('Note disappeared')

    // In an actual app, its backend must ALSO enforce authorization.
    current.archived = true
    desk.archivedIds.push(id)
    desk.currentId = null
  }

  function canArchive({ id }: { id: string }) {
    if (desk.currentId !== id) return false

    const targetNote = findNote(id)
    return Boolean(targetNote && !targetNote.archived)
  }

  function mayArchive() {
    return desk.canArchive // Also checked again after confirmation.
  }

  function getContext() {
    return {
      currentId: desk.currentId,
      notes: desk.notes.map(({ id, title, archived, checklist }) => ({
        id,
        title,
        archived,
        checklist: [...checklist],
      })),
      // Permission is intentionally NOT in model context. authorize() reads it live.
    }
  }

  const open = defineCapability({
    name: 'note.open',
    description: 'Open a note from the list by id',
    args: { id: { type: 'string' } },
    effect: 'local',
    execute: openNote,
    confirmation: 'none',
    available: canOpen,
  })

  const checklist = defineCapability({
    name: 'note.setChecklist',
    description: 'Replace the checklist of the opened note with named items',
    args: {
      note: { type: 'object', properties: { id: { type: 'string', minLength: 1 } } },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: { title: { type: 'string', minLength: 1 } },
        },
        minItems: 1,
        maxItems: 5,
      },
    },
    effect: 'local',
    execute: setChecklist,
    confirmation: 'none',
    available: canSetChecklist,
  })

  const archive = defineCapability({
    name: 'note.archive',
    description: 'Archive an opened note through the host-owned persistence function',
    args: { id: { type: 'string' } },
    effect: 'backend', // Confirmation is required by default.
    execute: archiveNote,
    available: canArchive,
    authorize: mayArchive,
  })

  const runtime = createCapabilityBuilder(planner)
    .add(open)
    .add(checklist)
    .add(archive)
    .build(getContext)

  return { desk, runtime }
}
