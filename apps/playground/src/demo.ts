import { reactive, toRaw } from 'vue'
import { CapabilityRuntime, type Capability, type Planner, type RuntimeOptions } from '@capability-runtime/core'
import { createOpenAICompatibleProvider } from '@capability-runtime/provider-openai-compatible'

export type Project = {
  id: string
  name: string
  summary: string
  details: { status: 'Planning' | 'In progress' | 'Done'; owner: string }
  tasks: { id: string; title: string }[]
  savedRevision: number
}

const samples = (): Project[] => [
  { id: 'atlas', name: 'Atlas launch', summary: 'Ship the customer-facing planning workspace.',
    details: { status: 'In progress', owner: 'Maya' },
    tasks: [{ id: 'a1', title: 'Review launch checklist' }, { id: 'a2', title: 'Prepare stakeholder update' }], savedRevision: 0 },
  { id: 'harbor', name: 'Harbor migration', summary: 'Move the onboarding flow to the new platform.',
    details: { status: 'Planning', owner: 'Leo' },
    tasks: [{ id: 'h1', title: 'Map existing dependencies' }], savedRevision: 0 },
]

// LOCAL DEMO simulated server persistence only. This never performs a network save.
const demoServer = new Map<string, Project>()
export const state = reactive<{ projects: Project[]; selectedId: string | null; lastSaved: string }>({
  projects: samples(), selectedId: null, lastSaved: '',
})

export function resetDemo(): void {
  state.projects = samples()
  state.selectedId = null
  state.lastSaved = ''
  demoServer.clear()
}

export function savedCopy(id: string): Project | undefined {
  const project = demoServer.get(id)
  return project && structuredClone(project)
}

function record(input: unknown, keys: string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null) ||
      Object.keys(input).length !== keys.length ||
      keys.some((key) => !Object.prototype.hasOwnProperty.call(input, key))) {
    throw new Error('Expected exactly: ' + keys.join(', '))
  }
  return input as Record<string, unknown>
}

function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 120) throw new Error('Invalid text')
  return value.trim()
}

function project(id: string): Project {
  const found = state.projects.find((item) => item.id === id)
  if (!found) throw new Error('Unknown project')
  return found
}

function selected(id: string): boolean {
  return state.selectedId === id && state.projects.some((item) => item.id === id)
}

const navigate: Capability<{ projectId: string }> = {
  name: 'project.navigate',
  description: 'Open the details screen for a project, using its id from context. Available even on the list screen.',
  parameters: { type: 'object', additionalProperties: false, required: ['projectId'], properties: { projectId: { type: 'string' } } },
  schema: { parse(input) { const data = record(input, ['projectId']); return { projectId: text(data.projectId) } } },
  effect: 'local', confirmation: 'none',
  available: ({ projectId }) => state.projects.some((item) => item.id === projectId),
  execute: ({ projectId }) => { state.selectedId = projectId },
}

const changeField: Capability<{ projectId: string; field: 'status' | 'owner'; value: string }> = {
  name: 'project.change_detail',
  description: 'Change a nested details.status (Planning, In progress, Done) or details.owner of an open project locally; not persisted.',
  parameters: { type: 'object', additionalProperties: false, required: ['projectId', 'field', 'value'], properties: {
    projectId: { type: 'string' }, field: { type: 'string', enum: ['status', 'owner'] }, value: { type: 'string' },
  } },
  schema: { parse(input) {
    const data = record(input, ['projectId', 'field', 'value'])
    const field = data.field
    const value = text(data.value)
    if (field !== 'status' && field !== 'owner') throw new Error('Invalid field')
    if (field === 'status' && !['Planning', 'In progress', 'Done'].includes(value)) throw new Error('Invalid status')
    return { projectId: text(data.projectId), field, value }
  } },
  effect: 'local', confirmation: 'none',
  available: ({ projectId }) => selected(projectId),
  execute: ({ projectId, field, value }) => {
    const details = project(projectId).details
    if (field === 'status') details.status = value as Project['details']['status']
    else details.owner = value
  },
}

const addTask: Capability<{ projectId: string; title: string }> = {
  name: 'project.add_task',
  description: 'Add a task to the open project task list locally; not persisted.',
  parameters: { type: 'object', additionalProperties: false, required: ['projectId', 'title'], properties: {
    projectId: { type: 'string' }, title: { type: 'string' },
  } },
  schema: { parse(input) { const data = record(input, ['projectId', 'title']); return { projectId: text(data.projectId), title: text(data.title) } } },
  effect: 'local', confirmation: 'none',
  available: ({ projectId }) => selected(projectId),
  execute: ({ projectId, title }) => {
    const tasks = project(projectId).tasks
    tasks.push({ id: `task-${crypto.randomUUID()}`, title })
  },
}

// Explicit host function: the model cannot save directly. Core pauses before calling this.
export function submitToLocalDemo(projectId: string): void {
  const source = project(projectId)
  source.savedRevision++
  demoServer.set(projectId, structuredClone(toRaw(source)))
  state.lastSaved = `${source.name} revision ${source.savedRevision} stored in LOCAL DEMO memory (not a remote server).`
}

const submit: Capability<{ projectId: string }> = {
  name: 'project.submit_local_demo',
  description: 'Submit the open project to LOCAL DEMO simulated in-memory server storage. Requires explicit user confirmation; NOT a real remote save.',
  parameters: { type: 'object', additionalProperties: false, required: ['projectId'], properties: { projectId: { type: 'string' } } },
  schema: { parse(input) { const data = record(input, ['projectId']); return { projectId: text(data.projectId) } } },
  effect: 'backend', confirmation: 'required',
  available: ({ projectId }) => selected(projectId),
  execute: ({ projectId }) => submitToLocalDemo(projectId),
}

export const capabilities = [navigate, changeField, addTask, submit]

export function createDemoOptions(planner: Planner = createOpenAICompatibleProvider({
  baseUrl: '/api/llm/v1', model: 'qwen3.8-flash-next-q2_0',
})): RuntimeOptions {
  return {
    planner,
    capabilities,
    getContext: () => ({
      screen: state.selectedId === null ? 'list' : 'details',
      selectedId: state.selectedId,
      projects: state.projects.map(({ id, name, summary, details, tasks, savedRevision }) =>
        ({ id, name, summary, details: { ...details }, tasks: tasks.map(({ id, title }) => ({ id, title })), savedRevision })),
    }),
  }
}

export function createDemoRuntime(planner?: Planner): CapabilityRuntime {
  return new CapabilityRuntime(createDemoOptions(planner))
}
