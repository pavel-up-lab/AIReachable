import { randomUUID } from 'node:crypto'
import { defineCapability } from '@aireachable/core'
import type { McpRuntimeOptions } from '@aireachable/mcp'

type ProjectStatus = 'Planning' | 'In progress' | 'Done'
type ProjectInput = {
  name: string
  summary: string
  owner: string
  status: ProjectStatus
  dueDate: string
}
type Project = ProjectInput & {
  id: string
  tasks: { id: string; title: string }[]
}
type ProjectFilter = ProjectStatus | 'All'

const STATUSES: string[] = ['Planning', 'In progress', 'Done']
const MAX_PROJECTS = 50
const MAX_SEARCH_LENGTH = 120
const MAX_TASK_LENGTH = 120

function initialProjects(): Project[] {
  return [
    {
      id: 'atlas',
      name: 'Atlas launch',
      summary: 'Ship the customer-facing planning workspace.',
      owner: 'Maya Chen',
      status: 'In progress',
      dueDate: '2026-12-18',
      tasks: [{ id: 'a1', title: 'Review launch checklist' }],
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
}

function isProjectInput(
  input: Omit<ProjectInput, 'status'> & { status: string },
): boolean {
  const date = `${input.dueDate}T00:00:00Z`

  return Boolean(
    input.name.trim() &&
    input.name.length <= 120 &&
    input.summary.trim() &&
    input.summary.length <= 240 &&
    input.owner.trim() &&
    input.owner.length <= 120 &&
    STATUSES.includes(input.status) &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) &&
    !Number.isNaN(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === input.dueDate,
  )
}

/** Separate synthetic workspace per authenticated MCP connection. */
export function createProjectOptions(): McpRuntimeOptions {
  const projects = initialProjects()
  let selectedId: string | null = null
  let query = ''
  let filter: ProjectFilter = 'All'

  function findProject(id: string): Project | undefined {
    return projects.find((project) => project.id === id)
  }

  function getContext() {
    const visibleProjectIds = projects
      .filter(
        (project) =>
          (filter === 'All' || project.status === filter) &&
          `${project.name} ${project.owner} ${project.summary}`
            .toLocaleLowerCase()
            .includes(query.toLocaleLowerCase()),
      )
      .map(({ id }) => id)

    return {
      screen: selectedId === null ? 'list' : 'details',
      selectedId,
      table: { query, filter, visibleProjectIds },
      projects: projects.map((project) => ({
        ...project,
        tasks: project.tasks.map((task) => ({ ...task })),
      })),
    }
  }

  const fields = {
    name: { type: 'string', minLength: 1 },
    summary: { type: 'string', minLength: 1 },
    owner: { type: 'string', minLength: 1 },
    status: { type: 'string', minLength: 1 },
    dueDate: { type: 'string', minLength: 10 },
  } as const
  const projectId = { type: 'string', minLength: 1 } as const

  const navigate = defineCapability({
    name: 'project.navigate',
    description: 'Open a project by its id from this server session.',
    args: { projectId },
    effect: 'local',
    confirmation: 'none',
    available: ({ projectId }) => !!findProject(projectId),
    execute: ({ projectId }) => {
      selectedId = projectId
    },
  })

  const search = defineCapability({
    name: 'project.search',
    description:
      'Search project names, owners and summaries. Empty query clears search.',
    args: { query: { type: 'string' } },
    effect: 'local',
    confirmation: 'none',
    available: ({ query }) =>
      query.length <= MAX_SEARCH_LENGTH && query === query.trim(),
    execute: ({ query: nextQuery }) => {
      query = nextQuery
      selectedId = null
    },
  })

  const filterProjects = defineCapability({
    name: 'project.filter',
    description: 'Filter by All, Planning, In progress or Done.',
    args: { status: { type: 'string', minLength: 1 } },
    effect: 'local',
    confirmation: 'none',
    available: ({ status }) => status === 'All' || STATUSES.includes(status),
    execute: ({ status }) => {
      filter = status as ProjectFilter
      selectedId = null
    },
  })

  const showList = defineCapability({
    name: 'project.show_list',
    description: 'Return to the project list, preserving search and filter.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    schema: {
      parse(input: unknown) {
        if (
          !input ||
          typeof input !== 'object' ||
          Array.isArray(input) ||
          Object.keys(input).length !== 0
        ) {
          throw new Error('Expected no arguments')
        }

        return {}
      },
    },
    effect: 'local',
    confirmation: 'none',
    execute: () => {
      selectedId = null
    },
  })

  const create = defineCapability({
    name: 'project.create',
    description:
      'Create a project in this isolated demo session; requires host approval.',
    args: fields,
    effect: 'local',
    available: (input) => projects.length < MAX_PROJECTS && isProjectInput(input),
    execute: (input) => {
      projects.push({
        id: randomUUID(),
        ...input,
        status: input.status as ProjectStatus,
        tasks: [],
      })
    },
  })

  const edit = defineCapability({
    name: 'project.edit',
    description: 'Replace all fields of a project; requires host approval.',
    args: { projectId, ...fields },
    effect: 'local',
    available: ({ projectId, ...input }) =>
      !!findProject(projectId) && isProjectInput(input),
    execute: ({ projectId, ...input }) => {
      Object.assign(findProject(projectId)!, {
        ...input,
        status: input.status as ProjectStatus,
      })
    },
  })

  const remove = defineCapability({
    name: 'project.delete',
    description: 'Remove a project by id; requires host approval.',
    args: { projectId },
    effect: 'local',
    available: ({ projectId }) => !!findProject(projectId),
    execute: ({ projectId }) => {
      const index = projects.findIndex((project) => project.id === projectId)
      projects.splice(index, 1)
      if (selectedId === projectId) selectedId = null
    },
  })

  const addTask = defineCapability({
    name: 'project.add_task',
    description: 'Add a task to the currently opened project.',
    args: { projectId, title: { type: 'string', minLength: 1 } },
    effect: 'local',
    confirmation: 'none',
    available: ({ projectId, title }) =>
      selectedId === projectId &&
      !!findProject(projectId) &&
      !!title.trim() &&
      title.length <= MAX_TASK_LENGTH,
    execute: ({ projectId, title }) => {
      findProject(projectId)!.tasks.push({ id: randomUUID(), title: title.trim() })
    },
  })

  return {
    planner: {
      propose: async () => {
        throw new Error('MCP tool calls do not use a planner')
      },
    },
    capabilities: [
      navigate,
      search,
      filterProjects,
      showList,
      create,
      edit,
      remove,
      addTask,
    ],
    getContext,
  }
}
