import {
  CapabilityRuntime,
  defineCapability,
  type Planner,
  type RuntimeOptions,
} from '@aireachable/core'
import {
  addProjectTask,
  createProject,
  deleteProject,
  filterProjects,
  getDemoContext,
  searchProjects,
  selected,
  showProjects,
  state,
  updateProject,
} from '../../../entities/project'
import type {
  ProjectFilter,
  ProjectInput,
  ProjectStatus,
} from '../../../entities/project'

const statuses: ProjectStatus[] = ['Planning', 'In progress', 'Done']
type ProjectArgs = ProjectInput & { projectId: string }

function isProjectInput(input: ProjectInput): boolean {
  return Boolean(
    input.name.trim() &&
    input.summary.trim() &&
    input.owner.trim() &&
    statuses.includes(input.status) &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) &&
    !Number.isNaN(Date.parse(`${input.dueDate}T00:00:00Z`)) &&
    new Date(`${input.dueDate}T00:00:00Z`).toISOString().slice(0, 10) === input.dueDate,
  )
}

function projectFields(input: ProjectArgs): ProjectInput {
  const { name, summary, owner, status, dueDate } = input
  return { name, summary, owner, status, dueDate }
}

function canCreate(input: ProjectInput) {
  return isProjectInput(input) && state.projects.length < 50
}

function createRecord(input: ProjectInput) {
  createProject(input)
}

function canEdit({ projectId, ...input }: ProjectArgs) {
  return state.projects.some((item) => item.id === projectId) && isProjectInput(input)
}

function editRecord(input: ProjectArgs) {
  updateProject(input.projectId, projectFields(input))
}

function canDelete({ projectId }: { projectId: string }) {
  return state.projects.some((item) => item.id === projectId)
}

function deleteRecord({ projectId }: { projectId: string }) {
  deleteProject(projectId)
}

function canNavigate({ projectId }: { projectId: string }) {
  return state.projects.some((item) => item.id === projectId)
}

function navigateTo({ projectId }: { projectId: string }) {
  state.selectedId = projectId
}

function canSearch({ query }: { query: string }) {
  return query.length <= 120 && query === query.trim()
}

function searchTable({ query }: { query: string }) {
  searchProjects(query)
}

function canFilter({ status }: { status: string }) {
  return ['All', ...statuses].includes(status)
}

function filterTable({ status }: { status: string }) {
  filterProjects(status as ProjectFilter)
}

function returnToList() {
  showProjects()
}

function canAddTask({ projectId, title }: { projectId: string; title: string }) {
  return selected(projectId) && title.length <= 120
}

function addTaskToProject({ projectId, title }: { projectId: string; title: string }) {
  addProjectTask(projectId, title)
}

const projectArgs = {
  projectId: { type: 'string', minLength: 1 },
  name: { type: 'string', minLength: 1 },
  summary: { type: 'string', minLength: 1 },
  owner: { type: 'string', minLength: 1 },
  status: { type: 'string', minLength: 1 },
  dueDate: { type: 'string', minLength: 10 },
} as const

const navigate = defineCapability({
  name: 'project.navigate',
  description: 'Open a project by its id from context.',
  args: { projectId: { type: 'string', minLength: 1 } },
  effect: 'local',
  confirmation: 'none',
  available: canNavigate,
  execute: navigateTo,
})

const search = defineCapability({
  name: 'project.search',
  description:
    'Search the project table by project name, owner or summary. Use an empty query to clear search and show all projects. Opens the list screen.',
  args: { query: { type: 'string' } },
  effect: 'local',
  confirmation: 'none',
  available: canSearch,
  execute: searchTable,
})

const filter = defineCapability({
  name: 'project.filter',
  description:
    'Filter the project table by exact status: All, Planning, In progress, or Done. Use All to clear the filter. Opens the list screen.',
  args: { status: { type: 'string', minLength: 1 } },
  effect: 'local',
  confirmation: 'none',
  available: canFilter,
  execute: filterTable,
})

const backToList = defineCapability({
  name: 'project.show_list',
  description:
    'Return from project details to the project table, preserving the current search and status filter.',
  schema: {
    parse(input: unknown): Record<string, never> {
      const hasUnexpectedArguments =
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.keys(input).length !== 0

      if (hasUnexpectedArguments) {
        throw new Error('Expected no arguments')
      }

      return {}
    },
  },
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {},
    required: [],
  },
  effect: 'local',
  confirmation: 'none',
  execute: returnToList,
})

const create = defineCapability({
  name: 'project.create',
  description:
    'Create a new project in local browser state. Supply name, summary, owner, status and due date; no project id is needed.',
  args: {
    name: projectArgs.name,
    summary: projectArgs.summary,
    owner: projectArgs.owner,
    status: projectArgs.status,
    dueDate: projectArgs.dueDate,
  },
  effect: 'local',
  // Creating records is a consequential operation; require explicit approval.
  available: canCreate,
  execute: createRecord,
})

const edit = defineCapability({
  name: 'project.edit',
  description:
    'Replace the fields of an existing project locally. Supply all fields and an id from context.',
  args: projectArgs,
  effect: 'local',
  available: canEdit,
  execute: editRecord,
})

const remove = defineCapability({
  name: 'project.delete',
  description:
    'Permanently remove a project from local browser state by its id. Requires user confirmation.',
  args: { projectId: { type: 'string', minLength: 1 } },
  effect: 'local',
  available: canDelete,
  execute: deleteRecord,
})

const addTask = defineCapability({
  name: 'project.add_task',
  description: 'Add a task to the open project locally.',
  args: {
    projectId: { type: 'string', minLength: 1 },
    title: { type: 'string', minLength: 1 },
  },
  effect: 'local',
  confirmation: 'none',
  available: canAddTask,
  execute: addTaskToProject,
})

export const capabilities = [
  navigate,
  search,
  filter,
  backToList,
  create,
  edit,
  remove,
  addTask,
]

export function createDemoOptions(planner: Planner): RuntimeOptions {
  return { planner, capabilities, getContext: getDemoContext }
}

export function createDemoRuntime(planner: Planner): CapabilityRuntime {
  return new CapabilityRuntime(createDemoOptions(planner))
}
