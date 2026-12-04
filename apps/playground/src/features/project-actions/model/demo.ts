import { CapabilityRuntime, type Capability, type Planner, type RuntimeOptions } from '@capability-runtime/core'
import { getDemoContext, project, selected, state, submitToMockApi } from '../../../entities/project'
import type { Project } from '../../../entities/project'
import { record, text } from '../../../shared/lib/validation'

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

export function createDemoOptions(planner: Planner): RuntimeOptions {
  return {
    planner,
    capabilities,
    getContext: getDemoContext,
  }
}

export function createDemoRuntime(planner: Planner): CapabilityRuntime {
  return new CapabilityRuntime(createDemoOptions(planner))
}
