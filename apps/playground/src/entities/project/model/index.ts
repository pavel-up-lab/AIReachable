import { reactive } from 'vue'
import { table, visibleProjects, resetTable } from './table'

export type ProjectStatus = 'Planning' | 'In progress' | 'Done'
export type Project = {
  id: string
  name: string
  summary: string
  owner: string
  status: ProjectStatus
  dueDate: string
  tasks: { id: string; title: string }[]
}
export type ProjectInput = Pick<
  Project,
  'name' | 'summary' | 'owner' | 'status' | 'dueDate'
>

const samples = (): Project[] => [
  {
    id: 'atlas',
    name: 'Atlas launch',
    summary: 'Ship the customer-facing planning workspace.',
    owner: 'Maya Chen',
    status: 'In progress',
    dueDate: '2026-12-18',
    tasks: [
      { id: 'a1', title: 'Review launch checklist' },
      { id: 'a2', title: 'Prepare stakeholder update' },
    ],
  },
  {
    id: 'harbor',
    name: 'Harbor migration',
    summary: 'Move onboarding to the new platform.',
    owner: 'Leo Martin',
    status: 'Planning',
    dueDate: '2027-01-08',
    tasks: [{ id: 'h1', title: 'Map existing dependencies' }],
  },
  {
    id: 'northstar',
    name: 'Northstar design',
    summary: 'Refresh the design system and documentation.',
    owner: 'Avery Kim',
    status: 'Done',
    dueDate: '2026-12-02',
    tasks: [],
  },
]

// Session-only synthetic state. Reloading restores samples; no project HTTP calls.
export const state = reactive<{ projects: Project[]; selectedId: string | null }>({
  projects: samples(),
  selectedId: null,
})

export function resetDemo(): void {
  state.projects = samples()
  state.selectedId = null
  resetTable()
}

export function project(id: string): Project {
  const found = state.projects.find((item) => item.id === id)
  if (!found) throw new Error('Unknown project')

  return found
}

export function selected(id: string): boolean {
  return state.selectedId === id && state.projects.some((item) => item.id === id)
}

function validInput(input: ProjectInput): boolean {
  return Boolean(
    input.name.trim() &&
    input.name.length <= 120 &&
    input.summary.trim() &&
    input.summary.length <= 240 &&
    input.owner.trim() &&
    input.owner.length <= 120 &&
    ['Planning', 'In progress', 'Done'].includes(input.status) &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) &&
    !Number.isNaN(Date.parse(`${input.dueDate}T00:00:00Z`)) &&
    new Date(`${input.dueDate}T00:00:00Z`).toISOString().slice(0, 10) === input.dueDate,
  )
}

export function createProject(input: ProjectInput): Project {
  if (!validInput(input)) throw new Error('Invalid project fields')

  const created: Project = { id: crypto.randomUUID(), ...input, tasks: [] }
  state.projects.push(created)

  return created
}

export function updateProject(id: string, input: ProjectInput): void {
  if (!validInput(input)) throw new Error('Invalid project fields')

  Object.assign(project(id), input)
}

export function deleteProject(id: string): void {
  const index = state.projects.findIndex((item) => item.id === id)
  if (index < 0) throw new Error('Unknown project')

  state.projects.splice(index, 1)
  if (state.selectedId === id) state.selectedId = null
}

export function addProjectTask(projectId: string, title: string): void {
  if (!title.trim() || title.length > 120) throw new Error('Invalid task title')

  project(projectId).tasks.push({ id: crypto.randomUUID(), title: title.trim() })
}

export function getDemoContext() {
  return {
    screen: state.selectedId === null ? 'list' : 'details',
    selectedId: state.selectedId,
    table: {
      query: table.query,
      filter: table.filter,
      visibleProjectIds: visibleProjects().map(({ id }) => id),
    },
    projects: state.projects.map(
      ({ id, name, summary, owner, status, dueDate, tasks }) => ({
        id,
        name,
        summary,
        owner,
        status,
        dueDate,
        tasks: tasks.map(({ id, title }) => ({ id, title })),
      }),
    ),
  }
}
