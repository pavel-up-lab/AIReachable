import { reactive } from 'vue'
import { CapabilityRuntime, type Capability, type Planner, type RuntimeOptions } from '@capability-runtime/core'
import { createOpenAICompatibleProvider } from '@capability-runtime/provider-openai-compatible'

export type Project = {
  id: string
  name: string
  summary: string
  details: { status: 'Planning' | 'In progress' | 'Done'; owner: string }
  tasks: { id: string; title: string }[]
  acknowledgedRequests: number
}

const samples = (): Project[] => [
  { id: 'atlas', name: 'Atlas launch', summary: 'Ship the customer-facing planning workspace.',
    details: { status: 'In progress', owner: 'Maya' },
     tasks: [{ id: 'a1', title: 'Review launch checklist' }, { id: 'a2', title: 'Prepare stakeholder update' }], acknowledgedRequests: 0 },
  { id: 'harbor', name: 'Harbor migration', summary: 'Move the onboarding flow to the new platform.',
    details: { status: 'Planning', owner: 'Leo' },
     tasks: [{ id: 'h1', title: 'Map existing dependencies' }], acknowledgedRequests: 0 },
]

// Fictional data only: never send real application data to this public demo API.
export const state = reactive<{ projects: Project[]; selectedId: string | null; lastResponse: string }>({
  projects: samples(), selectedId: null, lastResponse: '',
})

export function resetDemo(): void {
  state.projects = samples()
  state.selectedId = null
  state.lastResponse = ''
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

// Explicit host function: the model cannot call fetch directly. JSONPlaceholder
// acknowledges POSTs but does not persist them; only synthetic demo data is sent.
export async function submitToMockApi(projectId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const source = project(projectId)
  const response = await fetchImpl('https://jsonplaceholder.typicode.com/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      title: source.name,
      body: JSON.stringify({
        status: source.details.status, owner: source.details.owner,
        tasks: source.tasks.map(({ title }) => title),
      }),
      userId: 1,
    }),
  })
  if (response.status !== 201) throw new Error('Mock API did not accept the request')
  const result: unknown = await response.json()
  if (!result || typeof result !== 'object' || !('id' in result) ||
      typeof result.id !== 'number' || !Number.isSafeInteger(result.id) || result.id <= 0) {
    throw new Error('Mock API returned an invalid response')
  }
  source.acknowledgedRequests++
  state.lastResponse = `JSONPlaceholder acknowledged ${source.name} as post #${result.id}. This is a fake response: nothing was saved remotely.`
}

const submit: Capability<{ projectId: string }> = {
  name: 'project.submit_mock_api',
  description: 'POST the open fictional project to the public JSONPlaceholder mock API. Requires user confirmation. Its response is fake; no data is persisted.',
  parameters: { type: 'object', additionalProperties: false, required: ['projectId'], properties: { projectId: { type: 'string' } } },
  schema: { parse(input) { const data = record(input, ['projectId']); return { projectId: text(data.projectId) } } },
  effect: 'backend',
  available: ({ projectId }) => selected(projectId),
  execute: ({ projectId }) => submitToMockApi(projectId),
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
       projects: state.projects.map(({ id, name, summary, details, tasks, acknowledgedRequests }) =>
         ({ id, name, summary, details: { ...details }, tasks: tasks.map(({ id, title }) => ({ id, title })), acknowledgedRequests })),
    }),
  }
}

export function createDemoRuntime(planner?: Planner): CapabilityRuntime {
  return new CapabilityRuntime(createDemoOptions(planner))
}
